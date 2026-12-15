/**
 * Starts the real application on one rolled-back database transaction, with two organisations,
 * their users and signed-in sessions. Shared by the feature tests.
 */
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { BackgroundTasks } from '../../src/common/background';
import { hashPassword } from '../../src/common/password';
import { PrismaService } from '../../src/database/prisma.service';
import { RateLimiter } from '../../src/modules/auth/rate-limit';
import { FILE_STORAGE_ROOT } from '../../src/modules/files/file-storage';
import { FILE_SIGNING_SECRET } from '../../src/modules/files/files.service';
import { openSandbox } from './sandbox';

const PASSWORD = 'correct-horse-battery-42';
export const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;
export const PDF = Buffer.from('%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF\n');
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

export interface Session {
  cookie: string;
  csrf: string;
}

export type Who = 'admin' | 'manager' | 'outsider' | 'platform';

export async function startApp() {
  const storageDir = await mkdtemp(join(tmpdir(), 'actovara-e2e-'));
  const box = await openSandbox();
  const passwordHash = await hashPassword(PASSWORD);
  const orgA = randomUUID();
  const orgB = randomUUID();
  const run = randomUUID().slice(0, 8);
  const ids = {} as Record<Who, string>;

  await box.use({ scope: 'platform' });
  for (const id of [orgA, orgB]) {
    await box.tx.organisation.create({
      data: { id, name: `Org ${id.slice(0, 4)}`, email: 't@x.test', addressLine1: '1', city: 'London', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 20 },
    });
  }

  const people = [
    ['admin', 'org_admin', orgA],
    ['manager', 'manager', orgA],
    ['outsider', 'org_admin', orgB],
    ['platform', 'platform_admin', null],
  ] as const;
  for (const [who, role, orgId] of people) {
    await box.use(orgId ? { scope: 'tenant', orgId } : { scope: 'platform' });
    ids[who] = (
      await box.tx.user.create({
        data: { orgId, name: who, email: `${who}-${run}@x.test`, role, status: 'active', passwordHash, notificationPrefs: {} },
      })
    ).id;
  }

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(box.prisma)
    .overrideProvider(FILE_STORAGE_ROOT)
    .useValue(storageDir)
    .overrideProvider(FILE_SIGNING_SECRET)
    .useValue('e2e-signing-secret-of-at-least-32-chars')
    .overrideProvider(RateLimiter)
    .useValue({ hit: () => null })
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  configureApp(app);
  await app.init();

  const server = () => app.getHttpServer();
  const sessions = {} as Record<Who, Session>;
  for (const [who] of people) {
    const res = await request(server()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: `${who}-${run}@x.test`, password: PASSWORD }).expect(200);
    const cookie = String(res.headers['set-cookie']).split(';')[0];
    const csrf = (await request(server()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data.csrfToken;
    sessions[who] = { cookie, csrf };
  }

  const get = (path: string, s: Session = sessions.admin) => request(server()).get(`/api${path}`).set('Cookie', s.cookie);
  const write = (method: 'post' | 'patch' | 'delete', path: string, s: Session = sessions.admin) =>
    request(server())[method](`/api${path}`).set('Cookie', s.cookie).set('X-CSRF-Token', s.csrf);

  return {
    app,
    box,
    server,
    orgA,
    orgB,
    run,
    ids,
    sessions,
    storageDir,
    get,
    post: (path: string, body?: object, s?: Session) => write('post', path, s).send(body ?? {}),
    patch: (path: string, body: object, s?: Session) => write('patch', path, s).send(body),
    del: (path: string, s?: Session) => write('delete', path, s),
    multipart: (path: string, s?: Session) => write('post', path, s),
    /** Waits for work started after a response. Call it before touching the database again. */
    idle: () => app.get(BackgroundTasks).idle(),
    async property(overrides: object = {}, s?: Session) {
      const res = await write('post', '/properties', s)
        .send({ name: 'Test House', address: { line1: '1 Test Street', city: 'London', postcode: 'SW1A 1AA' }, type: 'residential', ...overrides })
        .expect(201);
      return res.body.data as { _id: string; ragStatus: string; reference: string };
    },
    async close() {
      await app.close();
      await box.close();
      await rm(storageDir, { recursive: true, force: true });
    },
  };
}
