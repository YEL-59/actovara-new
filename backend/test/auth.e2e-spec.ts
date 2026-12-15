/** Login, logout and session checks (task 3.2) against a real database; rolled back at the end. */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/password';
import { PrismaService } from '../src/database/prisma.service';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { hashToken } from '../src/modules/auth/session.service';
import { openSandbox } from './support/sandbox';

const PASSWORD = 'correct-horse-battery-42';
const HOUR = 3_600_000;
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;

describe('authentication', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  const orgId = randomUUID();
  const suspendedOrgId = randomUUID();
  const run = randomUUID().slice(0, 8);
  const mail = (who: string) => `${who}-${run}@x.test`;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    box = await openSandbox();
    const passwordHash = await hashPassword(PASSWORD);
    await box.use({ scope: 'platform' });
    for (const [id, status] of [[orgId, 'active'], [suspendedOrgId, 'suspended']] as const) {
      await box.tx.organisation.create({ data: { id, name: 'T', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 9, status } });
    }
    const people = [
      ['admin', orgId, 'org_admin', 'active', passwordHash],
      ['deactivated', orgId, 'manager', 'deactivated', passwordHash],
      ['invited', orgId, 'manager', 'invited', passwordHash],
      ['nopassword', orgId, 'manager', 'active', null],
      ['suspended', suspendedOrgId, 'org_admin', 'active', passwordHash],
      ['platform', null, 'platform_admin', 'active', passwordHash],
    ] as const;
    for (const [who, org, role, status, hash] of people) {
      const user = await box.tx.user.create({ data: { orgId: org, name: who, email: mail(who), role, status, passwordHash: hash, notificationPrefs: {} } });
      ids[who] = user.id;
    }
    await box.use({ scope: 'platform' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PrismaService).useValue(box.prisma)
      // Rate limits have their own tests (protection.e2e-spec.ts).
      .overrideProvider(RateLimiter).useValue({ hit: () => null })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await box?.close();
  });

  const login = (who: string, password = PASSWORD, extra: object = {}) =>
    request(app.getHttpServer()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: mail(who), password, ...extra });
  const cookieOf = (res: request.Response) => String(res.headers['set-cookie']?.[0] ?? '');
  const sessionCookie = (res: request.Response) => cookieOf(res).split(';')[0];
  const me = (cookie: string) => request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie);
  const tokenOf = (cookie: string) => cookie.split('=')[1];
  async function session(cookie: string, orgScope: string | null = orgId) {
    await box.use(orgScope ? { scope: 'tenant', orgId: orgScope } : { scope: 'platform' });
    return box.tx.session.findUniqueOrThrow({ where: { tokenHash: hashToken(tokenOf(cookie)) } });
  }
  const change = async (cookie: string, data: object) => {
    const row = await session(cookie);
    await box.tx.session.update({ where: { id: row.id }, data });
  };

  describe('success', () => {
    it('signs in, sets a protected cookie and returns no secrets', async () => {
      const res = await login('admin').expect(200);
      expect(res.body).toMatchObject({ success: true, data: { user: { _id: ids.admin, role: 'org_admin', orgId }, org: { _id: orgId, status: 'active' } } });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|tokenHash|csrf|argon2/i);
      expect(cookieOf(res)).toMatch(/^actovara_session=[\w-]{43};/);
      for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(cookieOf(res)).toContain(flag);
      expect(cookieOf(res)).not.toMatch(/Max-Age|Expires|Domain/);
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('ignores letter case in the email and stores only a hash of the token', async () => {
      const res = await request(app.getHttpServer()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: mail('admin').toUpperCase(), password: PASSWORD }).expect(200);
      const row = await session(sessionCookie(res));
      expect(row.tokenHash).not.toBe(tokenOf(sessionCookie(res)));
      expect(row.remember).toBe(false);
      expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeLessThanOrEqual(12 * HOUR + 60_000);
    });

    it('keeps a "remember me" session for 30 days', async () => {
      const res = await login('admin', PASSWORD, { remember: true }).expect(200);
      expect(cookieOf(res)).toContain('Max-Age=2592000');
      const row = await session(sessionCookie(res));
      expect(row.expiresAt.getTime() - row.lastSeenAt.getTime()).toBe(30 * 24 * HOUR);
    });

    it('returns the signed-in user from /me', async () => {
      const cookie = sessionCookie(await login('admin'));
      const res = await me(cookie).expect(200);
      expect(res.body.data).toMatchObject({ user: { _id: ids.admin }, org: { _id: orgId } });
    });

    it('signs in a platform administrator without an organisation', async () => {
      const res = await login('platform').expect(200);
      expect(res.body.data.org).toBeNull();
      await me(sessionCookie(res)).expect(200);
    });

    it('ends the session on logout and clears the cookie', async () => {
      const cookie = sessionCookie(await login('admin'));
      const { csrfToken } = (await request(app.getHttpServer()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data;
      const out = await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', cookie).set('X-CSRF-Token', csrfToken).expect(200);
      expect(cookieOf(out)).toMatch(/actovara_session=;.*Expires=Thu, 01 Jan 1970/);
      await me(cookie).expect(401);
    });
  });

  describe('wrong password', () => {
    it('is refused without a cookie, with the same answer as an unknown email', async () => {
      const wrong = await login('admin', 'not-the-password-99').expect(401);
      const unknown = await login('nobody').expect(401);
      expect(wrong.headers['set-cookie']).toBeUndefined();
      expect(wrong.body.message).toBe(unknown.body.message);
      expect(JSON.stringify(wrong.body)).not.toContain(mail('admin'));
    });

    it('validates input and rejects unknown fields', async () => {
      await login('admin', '').expect(400);
      await login('admin', 'x'.repeat(201)).expect(400);
      await login('admin', PASSWORD, { orgId: suspendedOrgId }).expect(400);
    });
  });

  describe('inactive user', () => {
    it.each(['deactivated', 'invited', 'nopassword'])('refuses a %s account like a wrong password', async (who) => {
      const res = await login(who).expect(401);
      expect(res.body.message).toBe('The email or password is incorrect.');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('ends an open session when the user is deactivated', async () => {
      const cookie = sessionCookie(await login('admin'));
      await box.use({ scope: 'tenant', orgId });
      await box.tx.user.update({ where: { id: ids.admin }, data: { status: 'deactivated' } });
      await me(cookie).expect(401);
      await box.use({ scope: 'tenant', orgId });
      await box.tx.user.update({ where: { id: ids.admin }, data: { status: 'active' } });
    });
  });

  describe('suspended organisation', () => {
    it('refuses sign-in, but says why only to someone with the password', async () => {
      expect((await login('suspended').expect(403)).body.message).toMatch(/suspended/);
      expect((await login('suspended', 'not-the-password-99').expect(401)).body.message).not.toMatch(/suspended/);
    });

    it('blocks an open session once the organisation is suspended', async () => {
      const cookie = sessionCookie(await login('admin'));
      await box.use({ scope: 'platform' });
      await box.tx.organisation.update({ where: { id: orgId }, data: { status: 'suspended' } });
      await me(cookie).expect(403);
      await box.use({ scope: 'platform' });
      await box.tx.organisation.update({ where: { id: orgId }, data: { status: 'active' } });
      await me(cookie).expect(200);
    });
  });

  describe('expired session', () => {
    it('is refused', async () => {
      const cookie = sessionCookie(await login('admin'));
      await change(cookie, { expiresAt: new Date(Date.now() - 1000) });
      await me(cookie).expect(401);
    });

    it('moves the idle limit forward while the session is used', async () => {
      const cookie = sessionCookie(await login('admin'));
      await change(cookie, { lastSeenAt: new Date(Date.now() - 2 * HOUR), expiresAt: new Date(Date.now() + HOUR) });
      await me(cookie).expect(200);
      expect((await session(cookie)).expiresAt.getTime()).toBeGreaterThan(Date.now() + 11 * HOUR);
    });

    it('never extends a "remember me" session', async () => {
      const cookie = sessionCookie(await login('admin', PASSWORD, { remember: true }));
      const end = new Date(Date.now() + HOUR);
      await change(cookie, { lastSeenAt: new Date(Date.now() - 2 * HOUR), expiresAt: end });
      await me(cookie).expect(200);
      expect((await session(cookie)).expiresAt.getTime()).toBe(end.getTime());
    });
  });

  describe('without a valid session', () => {
    it.each([undefined, 'actovara_session=', 'actovara_session=forged-token-value-1234567890', 'other=1'])('refuses cookie %s', async (cookie) => {
      const call = request(app.getHttpServer()).get('/api/auth/me');
      await (cookie === undefined ? call : call.set('Cookie', cookie)).expect(401);
    });

    it('refuses logout and leaves health public', async () => {
      await request(app.getHttpServer()).post('/api/auth/logout').expect(401);
      expect((await request(app.getHttpServer()).get('/api/health')).status).not.toBe(401);
    });
  });
});
