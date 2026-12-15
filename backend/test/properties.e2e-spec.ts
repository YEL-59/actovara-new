/**
 * Properties CRUD, requirement seeding, search/filters/sorting, archive/restore, contacts,
 * assigned manager, cover photo upload/replace/remove and tenant isolation (task 4.4).
 */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { randomUUID } from 'node:crypto';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/password';
import { PrismaService } from '../src/database/prisma.service';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { FILE_STORAGE_ROOT } from '../src/modules/files/file-storage';
import { FILE_SIGNING_SECRET } from '../src/modules/files/files.service';
import { openSandbox } from './support/sandbox';

const PASSWORD = 'correct-horse-battery-42';
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;
const SECRET = 'properties-e2e-signing-secret-32-chars';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x12, 0x00, 0x00, 0x00]), Buffer.from('WEBP'), Buffer.from('VP8 ')]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>');

interface Session {
  cookie: string;
  csrf: string;
}

describe('properties (e2e)', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  let storageDir: string;
  const orgA = randomUUID();
  const orgB = randomUUID();
  const run = randomUUID().slice(0, 8);
  const ids: Record<string, string> = {};
  const sessions: Record<'admin' | 'manager' | 'outsider' | 'platform', Session> = {} as never;
  const code = (prefix: string) => `${prefix}_${run}`.toUpperCase();

  let globalResTypeId: string;
  let globalHmoOnlyId: string;
  let orgATypeId: string;
  let orgBTypeId: string;
  let inactiveGlobalTypeId: string;

  const server = () => app.getHttpServer();
  const get = (path: string, s = sessions.admin) => request(server()).get(`/api${path}`).set('Cookie', s.cookie);
  const send = (method: 'post' | 'patch' | 'delete', path: string, s = sessions.admin, body?: object) => {
    const call = request(server())[method](`/api${path}`).set('Cookie', s.cookie).set('X-CSRF-Token', s.csrf);
    return body ? call.send(body) : call;
  };

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), 'actovara-e2e-props-'));
    box = await openSandbox();
    const passwordHash = await hashPassword(PASSWORD);

    await box.use({ scope: 'platform' });
    for (const id of [orgA, orgB]) {
      await box.tx.organisation.create({
        data: { id, name: `Org ${id.slice(0, 4)}`, email: 't@x.test', addressLine1: '1', city: 'London', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 20 },
      });
    }

    globalResTypeId = (
      await box.tx.complianceType.create({
        data: { orgId: null, name: 'Test Gas', code: code('TGAS'), category: 'Gas', applicableTo: ['residential', 'hmo'], defaultRenewalMonths: 12, storeOnly: false, affectsRag: true, sortOrder: 1, active: true },
      })
    ).id;
    globalHmoOnlyId = (
      await box.tx.complianceType.create({
        data: { orgId: null, name: 'Test HMO', code: code('THMO'), category: 'Licensing', applicableTo: ['hmo'], defaultRenewalMonths: 60, storeOnly: false, affectsRag: true, sortOrder: 2, active: true },
      })
    ).id;
    inactiveGlobalTypeId = (
      await box.tx.complianceType.create({
        data: { orgId: null, name: 'Test Inactive', code: code('TINA'), category: 'Other', applicableTo: ['residential', 'hmo'], defaultRenewalMonths: 12, storeOnly: false, affectsRag: true, sortOrder: 3, active: false },
      })
    ).id;

    await box.use({ scope: 'tenant', orgId: orgA });
    orgATypeId = (
      await box.tx.complianceType.create({
        data: { orgId: orgA, name: 'Org A Insurance', code: code('OINS'), category: 'Insurance', applicableTo: ['residential', 'hmo'], defaultRenewalMonths: null, storeOnly: false, affectsRag: false, sortOrder: 4, active: true },
      })
    ).id;

    await box.use({ scope: 'tenant', orgId: orgB });
    orgBTypeId = (
      await box.tx.complianceType.create({
        data: { orgId: orgB, name: 'Org B Secret', code: code('OBSEC'), category: 'Other', applicableTo: ['residential', 'hmo'], defaultRenewalMonths: null, storeOnly: false, affectsRag: false, sortOrder: 5, active: true },
      })
    ).id;

    const addUser = async (who: string, role: 'org_admin' | 'manager' | 'platform_admin', orgId: string | null, status: 'active' | 'deactivated' = 'active') => {
      await box.use(orgId ? { scope: 'tenant', orgId } : { scope: 'platform' });
      ids[who] = (
        await box.tx.user.create({
          data: { orgId, name: who, email: `${who}-${run}@x.test`, role, status, passwordHash, notificationPrefs: {} },
        })
      ).id;
    };
    await addUser('admin', 'org_admin', orgA);
    await addUser('manager', 'manager', orgA);
    await addUser('inactiveMgr', 'manager', orgA, 'deactivated');
    await addUser('outsider', 'org_admin', orgB);
    await addUser('platform', 'platform_admin', null);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(box.prisma)
      .overrideProvider(FILE_STORAGE_ROOT)
      .useValue(storageDir)
      .overrideProvider(FILE_SIGNING_SECRET)
      .useValue(SECRET)
      .overrideProvider(RateLimiter)
      .useValue({ hit: () => null })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    for (const who of ['admin', 'manager', 'outsider', 'platform'] as const) {
      const res = await request(server()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: `${who}-${run}@x.test`, password: PASSWORD }).expect(200);
      const cookie = String(res.headers['set-cookie']).split(';')[0];
      const csrf = (await request(server()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data.csrfToken;
      sessions[who] = { cookie, csrf };
    }
  });

  afterAll(async () => {
    await app?.close();
    await box?.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  const validPayload = (overrides: object = {}) => ({
    name: '12 Oak Street',
    address: { line1: '12 Oak Street', city: 'Manchester', postcode: 'm1 4bt' },
    type: 'residential',
    units: 4,
    floors: 2,
    managerId: ids.manager,
    contacts: [{ name: 'Mark Ellis', role: 'Caretaker', email: 'MARK@EXAMPLE.COM', phone: '07700 900111' }],
    coverImageUrl: '/images/properties/brookfield-house.svg',
    ...overrides,
  });

  it('creates a property, generates reference, seeds matching requirements, and validates inputs', async () => {
    const res = await send('post', '/properties', sessions.admin, validPayload()).expect(201);
    const created = res.body.data;
    expect(created).toMatchObject({
      orgId: orgA,
      reference: 'REF-001',
      name: '12 Oak Street',
      address: { line1: '12 Oak Street', city: 'Manchester', postcode: 'M1 4BT' },
      type: 'residential',
      units: 4,
      floors: 2,
      managerId: ids.manager,
      contacts: [{ name: 'Mark Ellis', role: 'Caretaker', email: 'mark@example.com', phone: '07700 900111' }],
      coverImageUrl: '/images/properties/brookfield-house.svg',
      status: 'active',
      ragStatus: 'red',
    });

    // Requirements created only for active global + own org types matching 'residential'.
    await box.use({ scope: 'tenant', orgId: orgA });
    const reqs = await box.tx.propertyRequirement.findMany({ where: { propertyId: created._id }, select: { complianceTypeId: true } });
    const typeIds = reqs.map((r) => r.complianceTypeId);
    expect(typeIds).toContain(globalResTypeId);
    expect(typeIds).toContain(orgATypeId);
    expect(typeIds).not.toContain(globalHmoOnlyId);
    expect(typeIds).not.toContain(inactiveGlobalTypeId);
    expect(typeIds).not.toContain(orgBTypeId);

    // Rejects duplicate reference (case-insensitive), bad postcode, inactive/outsider manager, bad preset, bad contact.
    await send('post', '/properties', sessions.admin, validPayload({ reference: 'ref-001' })).expect(400);
    await send('post', '/properties', sessions.admin, validPayload({ address: { line1: '1', city: 'L', postcode: 'INVALID' } })).expect(400);
    await send('post', '/properties', sessions.admin, validPayload({ managerId: ids.inactiveMgr })).expect(400);
    await send('post', '/properties', sessions.admin, validPayload({ managerId: ids.outsider })).expect(400);
    await send('post', '/properties', sessions.admin, validPayload({ coverImageUrl: 'https://evil.example/a.png' })).expect(400);
    await send('post', '/properties', sessions.admin, validPayload({ contacts: [{ name: 'Bad', email: 'not-email' }] })).expect(400);
  });

  it('edits property, keeps blank reference, adds missing requirements on type change, and removes none', async () => {
    const created = (await send('post', '/properties', sessions.manager, validPayload({ reference: 'CUSTOM-10' })).expect(201)).body.data;
    const id = created._id;

    // Blank reference keeps CUSTOM-10; changing type residential -> hmo adds HMO requirement.
    const updated = (
      await send('patch', `/properties/${id}`, sessions.manager, {
        name: '12 Oak Street Annex',
        reference: '   ',
        type: 'hmo',
        managerId: null,
        contacts: [{ name: 'Jane Doe', role: 'Manager' }],
      }).expect(200)
    ).body.data;

    expect(updated.reference).toBe('CUSTOM-10');
    expect(updated.name).toBe('12 Oak Street Annex');
    expect(updated.type).toBe('hmo');
    expect(updated.managerId).toBeUndefined();
    expect(updated.contacts).toEqual([{ name: 'Jane Doe', role: 'Manager' }]);

    await box.use({ scope: 'tenant', orgId: orgA });
    const reqs = await box.tx.propertyRequirement.findMany({ where: { propertyId: id }, select: { complianceTypeId: true } });
    expect(reqs.map((r) => r.complianceTypeId)).toContain(globalHmoOnlyId);
    expect(reqs.map((r) => r.complianceTypeId)).toContain(globalResTypeId);
  });

  it('archives and restores properties, blocking writes with 409 while archived', async () => {
    const created = (await send('post', '/properties', sessions.admin, validPayload({ reference: 'ARCH-1' })).expect(201)).body.data;
    const id = created._id;

    const archived = (await send('post', `/properties/${id}/archive`, sessions.admin, { reason: 'Sold' }).expect(200)).body.data;
    expect(archived.status).toBe('archived');
    await send('post', `/properties/${id}/archive`, sessions.admin, {}).expect(409);

    // Archived properties refuse updates and cover uploads/removals.
    await send('patch', `/properties/${id}`, sessions.admin, { name: 'Blocked' }).expect(409);
    await request(server())
      .post(`/api/properties/${id}/cover`)
      .set('Cookie', sessions.admin.cookie)
      .set('X-CSRF-Token', sessions.admin.csrf)
      .attach('file', PNG, { filename: 'cover.png', contentType: 'image/png' })
      .expect(409);
    await send('delete', `/properties/${id}/cover`, sessions.admin).expect(409);

    const restored = (await send('post', `/properties/${id}/restore`, sessions.admin).expect(200)).body.data;
    expect(restored.status).toBe('active');
    await send('post', `/properties/${id}/restore`, sessions.admin).expect(409);
    await send('patch', `/properties/${id}`, sessions.admin, { name: 'Editable again' }).expect(200);
  });

  it('uploads, replaces, serves and removes cover photos cleanly', async () => {
    const created = (await send('post', '/properties', sessions.admin, validPayload({ reference: 'COV-1', coverImageUrl: undefined })).expect(201)).body.data;
    const id = created._id;
    expect(created.coverImageUrl).toBeUndefined();

    // Rejects SVG on cover upload.
    await request(server())
      .post(`/api/properties/${id}/cover`)
      .set('Cookie', sessions.admin.cookie)
      .set('X-CSRF-Token', sessions.admin.csrf)
      .attach('file', SVG, { filename: 'cover.svg', contentType: 'image/svg+xml' })
      .expect(400);

    // Upload valid PNG -> signed URL serves exact PNG bytes.
    const up1 = (
      await request(server())
        .post(`/api/properties/${id}/cover`)
        .set('Cookie', sessions.admin.cookie)
        .set('X-CSRF-Token', sessions.admin.csrf)
        .attach('file', PNG, { filename: 'front.png', contentType: 'image/png' })
        .expect(200)
    ).body.data;
    expect(up1.coverImageUrl).toMatch(/\/api\/files\//);
    const dl1 = await request(server()).get(new URL(up1.coverImageUrl).pathname).expect(200);
    expect(dl1.body).toEqual(PNG);

    await box.use({ scope: 'tenant', orgId: orgA });
    const firstFileId = (await box.tx.property.findUniqueOrThrow({ where: { id }, select: { coverFileId: true } })).coverFileId!;
    await access(join(storageDir, orgA, firstFileId));

    // Replace with WebP -> old disk object removed, new signed URL works.
    const up2 = (
      await request(server())
        .post(`/api/properties/${id}/cover`)
        .set('Cookie', sessions.admin.cookie)
        .set('X-CSRF-Token', sessions.admin.csrf)
        .attach('file', WEBP, { filename: 'front.webp', contentType: 'image/webp' })
        .expect(200)
    ).body.data;
    await expect(access(join(storageDir, orgA, firstFileId))).rejects.toThrow();
    const dl2 = await request(server()).get(new URL(up2.coverImageUrl).pathname).expect(200);
    expect(dl2.body).toEqual(WEBP);

    const secondFileId = (await box.tx.property.findUniqueOrThrow({ where: { id }, select: { coverFileId: true } })).coverFileId!;

    // Remove cover -> clears coverImageUrl and deletes disk file.
    const removed = (await send('delete', `/properties/${id}/cover`, sessions.admin).expect(200)).body.data;
    expect(removed.coverImageUrl).toBeUndefined();
    await expect(access(join(storageDir, orgA, secondFileId))).rejects.toThrow();
  });

  it('searches, filters, sorts, paginates and enforces tenant isolation', async () => {
    // Isolate a clean org for deterministic list/sort/filter assertions.
    const listOrg = randomUUID();
    await box.use({ scope: 'platform' });
    await box.tx.organisation.create({
      data: { id: listOrg, name: 'List Org', email: 'l@x.test', addressLine1: '1', city: 'London', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 5 },
    });
    await box.use({ scope: 'tenant', orgId: listOrg });
    const passwordHash = await hashPassword(PASSWORD);
    await box.tx.user.create({
      data: { orgId: listOrg, name: 'listAdmin', email: `list-${run}@x.test`, role: 'org_admin', status: 'active', passwordHash, notificationPrefs: {} },
    });
    const loginRes = await request(server()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: `list-${run}@x.test`, password: PASSWORD }).expect(200);
    const cookie = String(loginRes.headers['set-cookie']).split(';')[0];
    const csrf = (await request(server()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data.csrfToken;
    const s = { cookie, csrf };

    // Disable global types temporarily? No: create properties and check search, status, type, rag, sort, pagination.
    const p1 = (await send('post', '/properties', s, validPayload({ name: 'Beta Court', reference: 'LST-1', address: { line1: '10 High St', city: 'Leeds', postcode: 'LS1 1AA' }, type: 'commercial', managerId: undefined })).expect(201)).body.data;
    const p2 = (await send('post', '/properties', s, validPayload({ name: 'Alpha House', reference: 'LST-2', address: { line1: '2 High St', city: 'Bristol', postcode: 'BS1 1AA' }, type: 'residential', managerId: undefined })).expect(201)).body.data;
    await send('post', `/properties/${p1._id}/archive`, s, {}).expect(200);

    // Default status=active shows only Alpha House; status=all shows both sorted by address numerically (2 before 10).
    const activeOnly = await get('/properties', s).expect(200);
    expect(activeOnly.body.data.map((p: { name: string }) => p.name)).toEqual(['Alpha House']);

    const allSorted = await get('/properties?status=all&sort=address', s).expect(200);
    expect(allSorted.body.data.map((p: { name: string }) => p.name)).toEqual(['Alpha House', 'Beta Court']);

    const searchLeeds = await get('/properties?status=all&search=leeds', s).expect(200);
    expect(searchLeeds.body.data.map((p: { _id: string }) => p._id)).toEqual([p1._id]);

    const descPaged = await get('/properties?status=all&sort=name&order=desc&page=1&limit=1', s).expect(200);
    expect(descPaged.body.data.map((p: { name: string }) => p.name)).toEqual(['Beta Court']);
    expect(descPaged.body.meta).toEqual({ page: 1, limit: 1, total: 2, totalPage: 2 });

    // Cross-tenant isolation: orgA cannot read/edit/archive/restore/cover listOrg's property; platform_admin gets 403.
    await get(`/properties/${p2._id}`, sessions.admin).expect(404);
    await send('patch', `/properties/${p2._id}`, sessions.admin, { name: 'Stolen' }).expect(404);
    await send('post', `/properties/${p2._id}/archive`, sessions.admin, {}).expect(404);
    await send('delete', `/properties/${p2._id}/cover`, sessions.admin).expect(404);
    await get('/properties', sessions.platform).expect(403);
  });
});
