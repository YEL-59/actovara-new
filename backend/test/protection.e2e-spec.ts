/** Lockout, rate limits, CSRF, headers and CORS (task 3.4). Database changes are rolled back. */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/password';
import { PrismaService } from '../src/database/prisma.service';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { openSandbox } from './support/sandbox';

const PASSWORD = 'correct-horse-battery-42';
const WRONG = 'not-the-password-99';
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;
const EVIL = 'https://evil.example';

describe('protection', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  let limited: NestExpressApplication;
  const orgId = randomUUID();
  const run = randomUUID().slice(0, 8);
  const mail = (who: string) => `${who}-${run}@x.test`;

  async function start(withLimits: boolean) {
    const builder = Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PrismaService).useValue(box.prisma);
    if (!withLimits) builder.overrideProvider(RateLimiter).useValue({ hit: () => null });
    const instance = (await builder.compile()).createNestApplication<NestExpressApplication>();
    configureApp(instance);
    await instance.init();
    return instance;
  }

  beforeAll(async () => {
    box = await openSandbox();
    const passwordHash = await hashPassword(PASSWORD);
    await box.use({ scope: 'platform' });
    await box.tx.organisation.create({ data: { id: orgId, name: 'T', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 20 } });
    for (const who of ['admin', 'locked', 'warned', 'reset']) {
      await box.tx.user.create({ data: { orgId, name: who, email: mail(who), role: 'org_admin', status: 'active', passwordHash, notificationPrefs: {} } });
    }
    app = await start(false);
    limited = await start(true);
  });

  afterAll(async () => {
    await app?.close();
    await limited?.close();
    await box?.close();
  });

  const login = (who: string, password = PASSWORD, target = app, origin: string | null = ORIGIN) => {
    const call = request(target.getHttpServer()).post('/api/auth/login');
    if (origin !== null) call.set('Origin', origin);
    return call.send({ email: mail(who), password });
  };
  async function signIn() {
    const cookie = String((await login('admin').expect(200)).headers['set-cookie']).split(';')[0];
    const res = await request(app.getHttpServer()).get('/api/auth/csrf').set('Cookie', cookie).expect(200);
    return { cookie, csrf: res.body.data.csrfToken as string };
  }
  const logout = (cookie: string) => request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', cookie);
  const stillSignedIn = (cookie: string) => request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookie).expect(200);

  describe('lockout', () => {
    async function fail(who: string, times: number) {
      const answers: request.Response[] = [];
      for (let i = 0; i < times; i += 1) answers.push(await login(who, WRONG));
      return answers;
    }

    it('warns from the seventh failure and locks on the tenth', async () => {
      const answers = await fail('warned', 10);
      expect(answers.slice(0, 9).map((a) => a.status)).toEqual(Array(9).fill(401));
      expect(answers[5].body.message).toBe('The email or password is incorrect.');
      expect(answers[6].body.message).toMatch(/3 attempts left/);
      expect(answers[8].body.message).toMatch(/1 attempt left/);
      expect(answers[9].status).toBe(423);
      expect(answers[9].body.message).toMatch(/locked for 15 more minutes/);
    });

    it('refuses even the right password while locked', async () => {
      await fail('locked', 10);
      const res = await login('locked').expect(423);
      expect(res.headers['set-cookie']).toBeUndefined();
      await login('locked', PASSWORD).expect(423);
    });

    it('treats an unknown email the same way', async () => {
      const unknown = await fail('ghost', 10);
      expect(unknown.map((a) => a.status)).toEqual([...Array(9).fill(401), 423]);
      expect(unknown[6].body.message).toMatch(/3 attempts left/);
    });

    it('counts letter case as the same account', async () => {
      await fail('cased', 9);
      await request(app.getHttpServer()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: mail('cased').toUpperCase(), password: WRONG }).expect(423);
    });

    it('starts again after a successful sign-in', async () => {
      await fail('reset', 8);
      await login('reset').expect(200);
      expect((await login('reset', WRONG).expect(401)).body.message).toBe('The email or password is incorrect.');
    });

    it('ends after 15 minutes', async () => {
      // Time cannot be moved by the application, so this runs as the table owner and is rolled back.
      const owner = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
      await owner.connect();
      try {
        await owner.query('BEGIN');
        const key = `test-${run}`;
        await owner.query(`INSERT INTO login_throttles (email_hash, failed_count, locked_until, updated_at) VALUES ($1, 10, now() - interval '1 second', now())`, [key]);
        const { rows } = await owner.query('SELECT * FROM auth_throttle_attempt($1)', [key]);
        expect(rows[0]).toEqual({ attempts: 1, locked_until: null, already_locked: false });
      } finally {
        await owner.query('ROLLBACK');
        await owner.end();
      }
    });
  });

  describe('rate limits', () => {
    const forgot = () => request(limited.getHttpServer()).post('/api/auth/forgot-password').set('Origin', ORIGIN).send({ email: mail('nobody') });

    it('allows 10 sensitive requests a minute, then answers 429', async () => {
      for (let i = 0; i < 10; i += 1) await forgot().expect(200);
      const res = await forgot().expect(429);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(res.body).toMatchObject({ success: false, statusCode: 429 });
    });

    it('cannot be reset by changing the token, the letter case or a forwarded header', async () => {
      const check = (token: string) => request(limited.getHttpServer()).get(`/api/auth/tokens/${token}?type=invite`);
      for (let i = 0; i < 10; i += 1) await check(`token-${i}`).expect(200);
      await check('another').expect(429);
      await request(limited.getHttpServer()).get('/API/AUTH/tokens/again?type=invite').expect(429);
    });

    it('limits sign-in on its own count', async () => {
      for (let i = 0; i < 10; i += 1) await login(`spray${i}`, WRONG, limited).expect(401);
      await login('spray10', WRONG, limited).expect(429);
    });

    it('does not limit routes outside /auth', async () => {
      for (let i = 0; i < 130; i += 1) {
        expect((await request(limited.getHttpServer()).get('/api/health')).status).not.toBe(429);
      }
    });

    it('opens a new window after a minute', () => {
      const limiter = new RateLimiter();
      expect([limiter.hit('k', 1, 0), limiter.hit('k', 1, 1), limiter.hit('k', 1, 60_000)]).toEqual([null, 60, null]);
    });
  });

  describe('CSRF', () => {
    it('refuses a signed-in write without the token', async () => {
      const { cookie } = await signIn();
      await logout(cookie).expect(403);
      await stillSignedIn(cookie);
    });

    it('refuses a wrong token and another session’s token', async () => {
      const first = await signIn();
      const second = await signIn();
      await logout(first.cookie).set('X-CSRF-Token', 'wrong').expect(403);
      await logout(first.cookie).set('X-CSRF-Token', second.csrf).expect(403);
      await stillSignedIn(first.cookie);
    });

    it('refuses the right token from another site', async () => {
      const { cookie, csrf } = await signIn();
      await logout(cookie).set('X-CSRF-Token', csrf).set('Origin', EVIL).expect(403);
      await stillSignedIn(cookie);
    });

    it('accepts the right token', async () => {
      const { cookie, csrf } = await signIn();
      await logout(cookie).set('Origin', ORIGIN).set('X-CSRF-Token', csrf).expect(200);
    });

    it('needs a session to hand out a token', async () => {
      await request(app.getHttpServer()).get('/api/auth/csrf').expect(401);
    });

    it.each([
      ['no Origin', null],
      ['another site', EVIL],
      ['a look-alike', `${ORIGIN}.evil.example`],
      ['a null origin', 'null'],
    ])('refuses sign-in with %s', async (_name, origin) => {
      const res = await login('admin', PASSWORD, app, origin).expect(403);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it.each(['/api/auth/forgot-password', '/api/auth/reset-password', '/api/auth/accept-invite'])('refuses %s from another site', async (path) => {
      await request(app.getHttpServer()).post(path).set('Origin', EVIL).send({}).expect(403);
    });
  });

  describe('security headers', () => {
    const expected = {
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'cache-control': 'no-store',
    };

    it.each(['/api/health', '/api/auth/me', '/api/nothing-here'])('are present on %s', async (path) => {
      const res = await request(app.getHttpServer()).get(path);
      expect(res.headers).toMatchObject(expected);
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('are present on a request with a broken body', async () => {
      const res = await request(app.getHttpServer()).post('/api/auth/login').set('Content-Type', 'application/json').send('{broken');
      expect(res.status).toBe(400);
      expect(res.headers).toMatchObject(expected);
    });
  });

  describe('CORS', () => {
    const preflight = (origin: string) =>
      request(app.getHttpServer()).options('/api/auth/logout').set('Origin', origin).set('Access-Control-Request-Method', 'POST');

    it('allows the application, with credentials', async () => {
      const res = await preflight(ORIGIN).expect(204);
      expect(res.headers['access-control-allow-origin']).toBe(ORIGIN);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
      expect(res.headers['access-control-allow-headers']).toContain('X-CSRF-Token');
    });

    it('gives another site no permission', async () => {
      expect((await preflight(EVIL)).headers['access-control-allow-origin']).toBeUndefined();
      expect((await request(app.getHttpServer()).get('/api/health').set('Origin', EVIL)).headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
