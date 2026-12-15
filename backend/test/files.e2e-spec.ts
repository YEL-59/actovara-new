/**
 * Private file storage and malware scanning (tasks 4.1 & 4.2) against real Postgres and a
 * temporary private directory on disk. Rolled back in the database and cleaned up on disk at the end.
 */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { createHash, randomUUID } from 'node:crypto';
import { access, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Controller, Get, Param, Post, UploadedFile as Uploaded, UseInterceptors } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/password';
import { DbContext, runInContext } from '../src/database/db-context';
import { PrismaService } from '../src/database/prisma.service';
import type { Performer } from '../src/modules/audit/audit.service';
import { By } from '../src/modules/auth/auth-context';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { ORG_USERS, Roles, Tenant } from '../src/modules/auth/roles';
import { FILE_STORAGE_ROOT } from '../src/modules/files/file-storage';
import { FILE_SIGNING_SECRET, FilesService } from '../src/modules/files/files.service';
import { EICAR_SIGNATURE, LocalDevScanner, MALWARE_SCANNER, MalwareScanner, ScanResult } from '../src/modules/files/scanner';
import { signFileToken } from '../src/modules/files/signed-url';
import { UploadedFile, uploadInterceptor } from '../src/modules/files/upload';
import { openSandbox } from './support/sandbox';

type TenantContext = Extract<DbContext, { scope: 'tenant' }>;

const PASSWORD = 'correct-horse-battery-42';
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;
const SECRET = 'e2e-file-signing-secret-over-32-characters';

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const HEIC = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypheic'), Buffer.from([0, 0, 0, 0]), Buffer.from('mif1heic')]);
const EICAR = Buffer.from(EICAR_SIGNATURE, 'ascii');
const PE_EXE = Buffer.from('MZ\x90\x00\x03\x00\x00\x00executable-payload');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

@Controller('files-probe')
class FilesProbeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  @Roles(...ORG_USERS)
  @Post('document')
  @UseInterceptors(uploadInterceptor('document'))
  uploadDocument(@Tenant() tenant: TenantContext, @By() by: Performer, @Uploaded() file?: UploadedFile) {
    return runInContext(this.prisma, tenant, (tx) =>
      this.files.storeUpload(tx, tenant, { buffer: file?.buffer, originalName: file?.originalname }, 'document', {
        by,
        entityType: 'certificate',
      }),
    );
  }

  @Roles(...ORG_USERS)
  @Post('photo')
  @UseInterceptors(uploadInterceptor('photo'))
  uploadPhoto(@Tenant() tenant: TenantContext, @By() by: Performer, @Uploaded() file?: UploadedFile) {
    return runInContext(this.prisma, tenant, (tx) =>
      this.files.storeUpload(tx, tenant, { buffer: file?.buffer, originalName: file?.originalname }, 'photo', {
        by,
        entityType: 'property',
      }),
    );
  }

  @Roles(...ORG_USERS)
  @Get(':id/direct')
  async downloadDirect(@Tenant() tenant: TenantContext, @Param('id') id: string) {
    const { file, bytes } = await this.files.downloadByPermission(tenant, id);
    return { id: file.id, size: bytes.length, checksum: file.checksum };
  }
}

class ToggleableScanner implements MalwareScanner {
  private readonly fallback = new LocalDevScanner();
  failNext = false;

  async scan(bytes: Buffer): Promise<ScanResult> {
    if (this.failNext) return { status: 'failed', reason: 'Scanner temporarily offline' };
    return this.fallback.scan(bytes);
  }
}

describe('private file storage and malware scanning (e2e)', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  let limitedApp: NestExpressApplication;
  let storageDir: string;
  const scanner = new ToggleableScanner();
  const orgA = randomUUID();
  const orgB = randomUUID();
  const run = randomUUID().slice(0, 8);
  let sessionA: { cookie: string; csrf: string };
  let sessionB: { cookie: string; csrf: string };

  const startApp = async (withRateLimit: boolean) => {
    const builder = Test.createTestingModule({ imports: [AppModule], controllers: [FilesProbeController] })
      .overrideProvider(PrismaService)
      .useValue(box.prisma)
      .overrideProvider(FILE_STORAGE_ROOT)
      .useValue(storageDir)
      .overrideProvider(FILE_SIGNING_SECRET)
      .useValue(SECRET)
      .overrideProvider(MALWARE_SCANNER)
      .useValue(scanner);
    if (!withRateLimit) builder.overrideProvider(RateLimiter).useValue({ hit: () => null });
    const instance = (await builder.compile()).createNestApplication<NestExpressApplication>();
    configureApp(instance);
    await instance.init();
    return instance;
  };

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'actovara-e2e-files-'));
    box = await openSandbox();
    const passwordHash = await hashPassword(PASSWORD);
    await box.use({ scope: 'platform' });
    for (const id of [orgA, orgB]) {
      await box.tx.organisation.create({
        data: { id, name: `Org ${id.slice(0, 4)}`, email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 10 },
      });
    }
    for (const [label, orgId] of [['a', orgA], ['b', orgB]] as const) {
      await box.use({ scope: 'tenant', orgId });
      await box.tx.user.create({
        data: { orgId, name: label, email: `${label}-${run}@x.test`, role: 'org_admin', status: 'active', passwordHash, notificationPrefs: {} },
      });
    }

    app = await startApp(false);
    limitedApp = await startApp(true);

    const signIn = async (label: string) => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/login')
        .set('Origin', ORIGIN)
        .send({ email: `${label}-${run}@x.test`, password: PASSWORD })
        .expect(200);
      const cookie = String(res.headers['set-cookie']).split(';')[0];
      const csrf = (await request(app.getHttpServer()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data.csrfToken;
      return { cookie, csrf };
    };
    sessionA = await signIn('a');
    sessionB = await signIn('b');
  });

  afterAll(async () => {
    await app?.close();
    await limitedApp?.close();
    await box?.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  afterEach(() => {
    scanner.failNext = false;
  });

  const upload = (path: string, s: { cookie: string; csrf: string }, bytes: Buffer, filename: string, contentType = 'application/pdf') =>
    request(app.getHttpServer())
      .post(`/api/files-probe/${path}`)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .attach('file', bytes, { filename, contentType });

  it('scans and stores validated uploads in org-scoped private paths with checksum', async () => {
    const res = await upload('document', sessionA, PDF, 'gas-safety.pdf', 'application/pdf').expect(201);
    const created = res.body.data;
    expect(created).toMatchObject({
      orgId: orgA,
      storageKey: `${orgA}/${created.id}`,
      name: 'gas-safety.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
      checksum: createHash('sha256').update(PDF).digest('hex'),
      scanStatus: 'clean',
    });

    await access(join(storageDir, orgA, created.id));
    // Nothing is reachable by static/public URLs.
    await request(app.getHttpServer()).get(`/storage/${orgA}/${created.id}`).expect(404);
    await request(app.getHttpServer()).get(`/api/storage/${orgA}/${created.id}`).expect(404);
  });

  it('rejects a renamed executable, SVG in photos, and oversize files', async () => {
    const exeRes = await upload('document', sessionA, PE_EXE, 'totally-a-cert.pdf', 'application/pdf').expect(400);
    expect(exeRes.body.errorSources[0].path).toBe('file');

    const svgRes = await upload('photo', sessionA, SVG, 'cover.png', 'image/png').expect(400);
    expect(svgRes.body.errorSources[0].path).toBe('file');

    const bigPhoto = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024 + 1 - PNG.length)]);
    await upload('photo', sessionA, bigPhoto, 'huge.png', 'image/png').expect(413);

    const bigDoc = Buffer.concat([PDF, Buffer.alloc(20 * 1024 * 1024 + 1 - PDF.length)]);
    await upload('document', sessionA, bigDoc, 'huge.pdf', 'application/pdf').expect(413);
  });

  it('blocks the EICAR test file (raw and embedded), keeps nothing on disk and records an audit event', async () => {
    await upload('document', sessionA, EICAR, 'eicar.com', 'application/octet-stream').expect(400);

    const filesBefore = await readdir(join(storageDir, orgA)).catch(() => []);
    const requestId = randomUUID();
    const res = await upload('document', sessionA, Buffer.concat([PDF, EICAR]), 'infected-cert.pdf', 'application/pdf')
      .set('X-Request-Id', requestId)
      .expect(400);
    expect(res.body.errorSources).toEqual([{ path: 'file', message: 'This file failed the security scan and was blocked.' }]);

    await upload('photo', sessionA, Buffer.concat([PNG, EICAR]), 'infected-cover.png', 'image/png').expect(400);

    const filesAfter = await readdir(join(storageDir, orgA)).catch(() => []);
    expect(filesAfter).toEqual(filesBefore);

    await box.use({ scope: 'tenant', orgId: orgA });
    const logs = await box.tx.auditLog.findMany({ where: { requestId } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ action: 'delete', entityType: 'certificate', orgId: orgA });
    expect(logs[0].summary).toContain('infected-cert.pdf');
  });

  it('holds unscanned uploads as pending, blocks downloads until clean, and supports background re-scan', async () => {
    const files = app.get(FilesService);
    scanner.failNext = true;
    const held = (await upload('document', sessionA, PDF, 'queued-eicr.pdf', 'application/pdf').expect(201)).body.data;
    expect(held.scanStatus).toBe('pending');
    scanner.failNext = false;

    // Unscanned files cannot be signed, downloaded directly, or downloaded via signed token.
    expect(() => files.signDownload(orgA, held)).toThrow();
    await request(app.getHttpServer()).get(`/api/files-probe/${held.id}/direct`).set('Cookie', sessionA.cookie).expect(409);

    const prematureToken = signFileToken({ orgId: orgA, fileId: held.id, disposition: 'inline' }, SECRET).token;
    await request(app.getHttpServer()).get(`/api/files/${prematureToken}`).expect(409);

    // Background scan completes as clean and skips already-scanned files.
    expect(await files.scanPendingFile({ scope: 'tenant', orgId: orgA }, held.id)).toBe('clean');
    expect(await files.scanPendingFile({ scope: 'tenant', orgId: orgA }, held.id)).toBe('skipped');

    // Cross-tenant direct download returns 404; own org succeeds.
    await request(app.getHttpServer()).get(`/api/files-probe/${held.id}/direct`).set('Cookie', sessionB.cookie).expect(404);
    await request(app.getHttpServer()).get(`/api/files-probe/${held.id}/direct`).set('Cookie', sessionA.cookie).expect(200);

    // If a pending file is found to be infected on background scan, it is quarantined and deleted from disk.
    scanner.failNext = true;
    const delayedInfected = (
      await upload('document', sessionA, Buffer.concat([PDF, EICAR]), 'delayed-bad.pdf', 'application/pdf').expect(201)
    ).body.data;
    scanner.failNext = false;
    expect(await files.scanPendingFile({ scope: 'tenant', orgId: orgA }, delayedInfected.id)).toBe('infected');
    await expect(access(join(storageDir, orgA, delayedInfected.id))).rejects.toThrow();
    await request(app.getHttpServer()).get(`/api/files-probe/${delayedInfected.id}/direct`).set('Cookie', sessionA.cookie).expect(409);
  });

  it('serves clean signed URLs safely and enforces expiry, tampering, org suspension and rate limits', async () => {
    const files = app.get(FilesService);
    const clean = (await upload('document', sessionA, PDF, 'eicr.pdf', 'application/pdf').expect(201)).body.data;

    const signed = files.signDownload(orgA, clean);
    const lifetimeMs = new Date(signed.expiresAt).getTime() - Date.now();
    expect(lifetimeMs).toBeGreaterThan(240_000);
    expect(lifetimeMs).toBeLessThanOrEqual(305_000);

    const downloadPath = new URL(signed.url).pathname;
    const dl = await request(app.getHttpServer()).get(downloadPath).expect(200);
    expect(dl.body).toEqual(PDF);
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
    expect(dl.headers['cache-control']).toBe('no-store');
    expect(dl.headers['referrer-policy']).toBe('no-referrer');
    expect(dl.headers['content-type']).toContain('application/pdf');
    expect(dl.headers['content-disposition']).toContain('inline; filename="eicr.pdf"');

    const cleanHeic = (await upload('document', sessionA, HEIC, 'meter.heic', 'image/heic').expect(201)).body.data;
    const heicSigned = files.signDownload(orgA, cleanHeic);
    const heicRes = await request(app.getHttpServer()).get(new URL(heicSigned.url).pathname).expect(200);
    expect(heicRes.headers['content-disposition']).toContain('attachment; filename="meter.heic"');

    await request(app.getHttpServer()).get(`${downloadPath}tampered`).expect(404);
    const expiredToken = signFileToken(
      { orgId: orgA, fileId: clean.id, disposition: 'inline', ttlSeconds: 1 },
      SECRET,
      new Date(Date.now() - 10_000),
    ).token;
    await request(app.getHttpServer()).get(`/api/files/${expiredToken}`).expect(410);

    await box.use({ scope: 'platform' });
    await box.tx.organisation.update({ where: { id: orgA }, data: { status: 'suspended' } });
    await request(app.getHttpServer()).get(downloadPath).expect(410);
    await box.use({ scope: 'platform' });
    await box.tx.organisation.update({ where: { id: orgA }, data: { status: 'active' } });

    const token = signFileToken({ orgId: orgA, fileId: randomUUID(), disposition: 'inline' }, SECRET).token;
    for (let i = 0; i < 60; i += 1) {
      await request(limitedApp.getHttpServer()).get(`/api/files/${token}`).expect(404);
    }
    const blocked = await request(limitedApp.getHttpServer()).get(`/api/files/${token}`).expect(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });
});
