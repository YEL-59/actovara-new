/**
 * Each audited event writes exactly one record (task 3.7). Every request carries its own request id, and
 * the records with that id are counted. Real database, rolled back at the end.
 */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { BackgroundTasks } from '../src/common/background';
import { hashPassword } from '../src/common/password';
import { PrismaService } from '../src/database/prisma.service';
import { changes } from '../src/modules/audit/audit.service';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { EMAIL_TRANSPORT, TestTransport } from '../src/modules/email/transport';
import { openSandbox } from './support/sandbox';

const PASSWORD = 'correct-horse-battery-42';
const NEW = 'another-long-passphrase-77';
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;

interface Session {
  cookie: string;
  csrf: string;
}

describe('audit records', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  const mail = new TestTransport();
  const orgId = randomUUID();
  const run = randomUUID().slice(0, 8);
  const address = (who: string) => `${who}-${run}@x.test`;
  const ids: Record<string, string> = {};
  let admin: Session;

  const server = () => app.getHttpServer();
  const idle = () => app.get(BackgroundTasks).idle();

  /** Runs one request and returns the response with the audit records it produced. */
  async function audited(call: request.Test) {
    const requestId = randomUUID();
    const res = await call.set('X-Request-Id', requestId);
    await idle();
    // The platform support view can read user, session and organisation records of every organisation.
    await box.use({ scope: 'platform' });
    const records = await box.tx.auditLog.findMany({ where: { requestId }, orderBy: { action: 'asc' } });
    for (const record of records) {
      expect(JSON.stringify(record)).not.toContain(PASSWORD);
      expect(JSON.stringify(record)).not.toMatch(/argon2|passwordHash":"\$/);
      expect(record.ip).toBeTruthy();
    }
    return { res, records };
  }

  const loginCall = (who: string, password = PASSWORD) =>
    request(server()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: address(who), password });
  async function session(res: request.Response): Promise<Session> {
    const cookie = String(res.headers['set-cookie']).split(';')[0];
    const csrf = (await request(server()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data.csrfToken;
    return { cookie, csrf };
  }
  const send = (method: 'post' | 'patch', path: string, s: Session, body: object = {}) =>
    request(server())[method](`/api${path}`).set('Cookie', s.cookie).set('X-CSRF-Token', s.csrf).send(body);
  const publicPost = (path: string, body: object) => request(server()).post(`/api/auth/${path}`).set('Origin', ORIGIN).send(body);
  const linkToken = (page: string) => new RegExp(`/${page}/([\\w-]{43})`).exec(mail.outbox.at(-1)!.text)![1];

  async function addUser(who: string, role: 'org_admin' | 'manager' | 'platform_admin', org: string | null = orgId) {
    await box.use(org ? { scope: 'tenant', orgId: org } : { scope: 'platform' });
    const passwordHash = await hashPassword(PASSWORD);
    ids[who] = (await box.tx.user.create({ data: { orgId: org, name: who, email: address(who), role, status: 'active', passwordHash, notificationPrefs: {} } })).id;
  }

  beforeAll(async () => {
    box = await openSandbox();
    await box.use({ scope: 'platform' });
    await box.tx.organisation.create({ data: { id: orgId, name: 'Audit Org', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 30 } });
    await addUser('boss', 'org_admin');
    await addUser('worker', 'manager');
    await addUser('root', 'platform_admin', null);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(box.prisma)
      .overrideProvider(EMAIL_TRANSPORT).useValue(mail)
      .overrideProvider(RateLimiter).useValue({ hit: () => null })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    admin = await session(await loginCall('boss').expect(200));
  });

  afterAll(async () => {
    await app?.close();
    await box?.close();
  });

  describe('sign in and out', () => {
    it.each([['boss', orgId, 'org_admin'], ['root', null, 'platform_admin']] as const)('records one login for %s', async (who, org, role) => {
      const { res, records } = await audited(loginCall(who));
      expect(res.status).toBe(200);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ action: 'login', entityType: 'session', orgId: org, actorId: ids[who], actorName: who, actorRole: role });
    });

    it('records one failed login for a wrong password, against that user', async () => {
      const { res, records } = await audited(loginCall('worker', 'not-the-password-99'));
      expect(res.status).toBe(401);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ action: 'login_failed', orgId, actorId: ids.worker });
    });

    it('records one failed login for an unknown email, without the address', async () => {
      const { records } = await audited(loginCall('nobody'));
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ action: 'login_failed', orgId: null, actorId: null, actorRole: 'system' });
      expect(JSON.stringify(records[0])).not.toContain(address('nobody'));
    });

    it('records one failure for each attempt up to and during a lockout', async () => {
      await addUser('guessed', 'manager');
      for (let i = 0; i < 9; i += 1) expect((await audited(loginCall('guessed', 'wrong-password-123'))).records).toHaveLength(1);
      const locking = await audited(loginCall('guessed', 'wrong-password-123'));
      const locked = await audited(loginCall('guessed'));
      for (const { res, records } of [locking, locked]) {
        expect(res.status).toBe(423);
        expect(records).toHaveLength(1);
        expect(records[0].summary).toBe('Failed sign-in attempt (account locked)');
      }
    });

    it('records one failure for a suspended organisation', async () => {
      await box.use({ scope: 'platform' });
      await box.tx.organisation.update({ where: { id: orgId }, data: { status: 'suspended' } });
      const { res, records } = await audited(loginCall('worker'));
      await box.use({ scope: 'platform' });
      await box.tx.organisation.update({ where: { id: orgId }, data: { status: 'active' } });
      expect(res.status).toBe(403);
      expect(records.map((r) => r.action)).toEqual(['login_failed']);
    });

    it('records one logout', async () => {
      const mine = await session(await loginCall('worker').expect(200));
      const { res, records } = await audited(send('post', '/auth/logout', mine));
      expect(res.status).toBe(200);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ action: 'logout', actorId: ids.worker, orgId });
    });

    it('records nothing for reading or for a request that is refused before it does anything', async () => {
      const mine = await session(await loginCall('worker').expect(200));
      expect((await audited(request(server()).get('/api/auth/me').set('Cookie', mine.cookie))).records).toHaveLength(0);
      expect((await audited(send('post', '/team/invite', mine, { name: 'x', email: address('x'), role: 'manager' }))).records).toHaveLength(0);
    });
  });

  describe('invitations and passwords', () => {
    it('records one invite, one resend, then the acceptance and its sign-in', async () => {
      const invited = await audited(send('post', '/team/invite', admin, { name: 'Newbie', email: address('newbie'), role: 'manager' }));
      expect(invited.records).toHaveLength(1);
      expect(invited.records[0]).toMatchObject({ action: 'create', entityType: 'user', entityId: invited.res.body.data._id, actorId: ids.boss, after: { role: 'manager', email: address('newbie') } });

      const resent = await audited(send('post', `/team/${invited.res.body.data._id}/resend-invite`, admin));
      expect(resent.records.map((r) => r.summary)).toEqual(['Resent the invitation to Newbie']);

      const accepted = await audited(publicPost('accept-invite', { token: linkToken('accept-invite'), name: 'Newbie', password: NEW }));
      expect(accepted.res.status).toBe(200);
      expect(accepted.records.map((r) => `${r.action} ${r.entityType}`).sort()).toEqual(['login session', 'update user']);
    });

    it('records no invite that fails', async () => {
      const { res, records } = await audited(send('post', '/team/invite', admin, { name: 'x', email: address('boss'), role: 'manager' }));
      expect(res.status).toBe(400);
      expect(records).toHaveLength(0);
    });

    it('records one password reset', async () => {
      await addUser('forgetful', 'manager');
      await publicPost('forgot-password', { email: address('forgetful') }).expect(200);
      await idle();
      const { res, records } = await audited(publicPost('reset-password', { token: linkToken('reset-password'), password: NEW }));
      expect(res.status).toBe(200);
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ action: 'update', entityType: 'user', entityId: ids.forgetful, summary: 'forgetful reset their password' });
    });
  });

  describe('roles and settings', () => {
    it('records one role change with before and after, and nothing for no change', async () => {
      await addUser('mover', 'manager');
      const changed = await audited(send('patch', `/team/${ids.mover}`, admin, { role: 'org_admin' }));
      expect(changed.records).toHaveLength(1);
      expect(changed.records[0]).toMatchObject({ action: 'update', entityType: 'user', entityId: ids.mover, actorId: ids.boss, before: { role: 'manager' }, after: { role: 'org_admin' } });
      expect((await audited(send('patch', `/team/${ids.mover}`, admin, { role: 'org_admin' }))).records).toHaveLength(0);
      const both = await audited(send('patch', `/team/${ids.mover}`, admin, { role: 'manager', status: 'deactivated' }));
      expect(both.records).toHaveLength(1);
      expect(both.records[0]).toMatchObject({ before: { role: 'org_admin', status: 'active' }, after: { role: 'manager', status: 'deactivated' } });
    });

    it('records one organisation profile change', async () => {
      const { records } = await audited(send('patch', '/settings/organisation', admin, { name: 'Renamed' }));
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ action: 'update', entityType: 'organisation', entityId: orgId, before: { name: 'Audit Org' }, after: { name: 'Renamed' } });
      expect((await audited(send('patch', '/settings/organisation', admin, { name: 'Renamed' }))).records).toHaveLength(0);
    });

    it('records one reminder settings change', async () => {
      const { records } = await audited(send('patch', '/settings/notifications', admin, { dueSoonDays: 21 }));
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({ summary: 'Updated reminder settings', before: { dueSoonDays: 60 }, after: { dueSoonDays: 21 } });
      expect((await audited(send('patch', '/settings/notifications', admin, { dueSoonDays: 21 }))).records).toHaveLength(0);
    });

    it('records nothing for a rejected change', async () => {
      expect((await audited(send('patch', '/settings/notifications', admin, { dueSoonDays: 0 }))).records).toHaveLength(0);
      expect((await audited(send('patch', `/team/${ids.boss}`, admin, { role: 'manager' }))).records).toHaveLength(0);
    });
  });

  describe('changes', () => {
    it('keeps only what differs', () => {
      expect(changes({ a: 1, b: [1], c: 'x' }, { a: 1, b: [2], c: 'x' })).toEqual({ before: { b: [1] }, after: { b: [2] } });
      expect(changes({ a: 1 }, { a: 1 })).toBeNull();
    });
  });
});
