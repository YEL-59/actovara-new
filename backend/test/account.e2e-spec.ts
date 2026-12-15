/** Password reset and invitations (task 3.3) against a real database; rolled back at the end. */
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
import { AccountService } from '../src/modules/auth/account.service';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { hashToken } from '../src/modules/auth/session.service';
import { EMAIL_TRANSPORT, TestTransport } from '../src/modules/email/transport';
import { openSandbox } from './support/sandbox';

const OLD = 'old-passphrase-for-tests-1';
const NEW = 'new-passphrase-for-tests-2';
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;

describe('password reset and invitations', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  const mail = new TestTransport();
  const orgId = randomUUID();
  const run = randomUUID().slice(0, 8);
  const address = (who: string) => `${who}-${run}@x.test`;
  const tenant = { scope: 'tenant' as const, orgId };
  const platform = { scope: 'platform' as const };
  let oldHash: string;

  beforeAll(async () => {
    box = await openSandbox();
    oldHash = await hashPassword(OLD);
    await box.use(platform);
    await box.tx.organisation.create({ data: { id: orgId, name: 'Test Lettings', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 50 } });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(box.prisma)
      .overrideProvider(EMAIL_TRANSPORT).useValue(mail)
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

  beforeEach(() => {
    mail.outbox.length = 0;
  });

  const server = () => request.agent(app.getHttpServer()).set('Origin', ORIGIN);
  const idle = () => app.get(BackgroundTasks).idle();
  const forgot = async (email: string) => {
    const res = await server().post('/api/auth/forgot-password').send({ email });
    await idle();
    return res;
  };
  const check = (token: string, type = 'password_reset') => server().get(`/api/auth/tokens/${token}`).query({ type });
  const reset = (token: string, password = NEW) => server().post('/api/auth/reset-password').send({ token, password });
  const accept = (token: string, extra: object = {}) => server().post('/api/auth/accept-invite').send({ token, name: 'New Person', password: NEW, ...extra });
  const login = (who: string, password: string) => server().post('/api/auth/login').send({ email: address(who), password });
  const linkToken = (page: string) => new RegExp(`/${page}/([\\w-]{43})`).exec(mail.outbox.at(-1)!.text)![1];

  async function user(who: string, status: 'active' | 'invited' | 'deactivated' = 'active', platformAdmin = false) {
    await box.use(platformAdmin ? platform : tenant);
    return box.tx.user.create({
      data: { orgId: platformAdmin ? null : orgId, name: who, email: address(who), role: platformAdmin ? 'platform_admin' : 'manager', status, passwordHash: status === 'invited' ? null : oldHash, notificationPrefs: {} },
    });
  }
  async function resetLink(who: string) {
    await user(who);
    await forgot(address(who)).then((r) => expect(r.status).toBe(200));
    return linkToken('reset-password');
  }
  async function inviteLink(who: string) {
    const invited = await user(who, 'invited');
    await box.use(tenant);
    const service = app.get(AccountService);
    await service.send(await service.invite(box.tx, invited, 'Test Lettings'));
    return { token: linkToken('accept-invite'), id: invited.id };
  }
  async function expire(token: string, table: 'invite' | 'reset') {
    await box.use(tenant);
    const args = { where: { tokenHash: hashToken(token) }, data: { expiresAt: new Date(Date.now() - 1000) } };
    await (table === 'invite' ? box.tx.inviteToken.update(args) : box.tx.passwordResetToken.update(args));
  }

  describe('forgot password', () => {
    it('answers unknown, inactive and known emails identically, and mails only the active account', async () => {
      await user('known');
      await user('gone', 'deactivated');
      await user('waiting', 'invited');
      const answers = [];
      for (const who of ['known', 'nobody', 'gone', 'waiting']) {
        const res = await forgot(address(who));
        answers.push({ status: res.status, body: res.body, cookie: res.headers['set-cookie'] });
      }
      expect(new Set(answers.map((a) => JSON.stringify(a))).size).toBe(1);
      expect(answers[0]).toMatchObject({ status: 200, body: { success: true, data: null } });
      expect(mail.outbox.map((m) => m.to)).toEqual([address('known')]);
    });

    it('rejects a malformed email', async () => {
      await server().post('/api/auth/forgot-password').send({ email: 'nonsense' }).expect(400);
    });

    it('stores only a hash, for 60 minutes, and logs the delivery', async () => {
      const token = await resetLink('hashed');
      await box.use(tenant);
      const row = await box.tx.passwordResetToken.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
      expect(row.tokenHash).not.toContain(token);
      expect(Math.round((row.expiresAt.getTime() - row.createdAt.getTime()) / 60_000)).toBe(60);
      const log = await box.tx.notificationLog.findFirstOrThrow({ where: { userId: row.userId } });
      expect(log).toMatchObject({ type: 'password_reset', status: 'sent' });
      expect(JSON.stringify(log)).not.toContain(token);
    });

    it('works for a platform administrator', async () => {
      await user('root', 'active', true);
      await forgot(address('root'));
      await reset(linkToken('reset-password')).expect(200);
      await login('root', NEW).expect(200);
    });
  });

  describe('reset password', () => {
    it('changes the password and signs out every session', async () => {
      const token = await resetLink('change');
      const cookie = String((await login('change', OLD).expect(200)).headers['set-cookie']).split(';')[0];
      expect((await check(token).expect(200)).body.data).toMatchObject({ status: 'valid', email: address('change'), orgName: 'Test Lettings', role: 'manager' });
      await reset(token).expect(200);
      await server().get('/api/auth/me').set('Cookie', cookie).expect(401);
      await login('change', OLD).expect(401);
      await login('change', NEW).expect(200);
    });

    it('refuses a reused link', async () => {
      const token = await resetLink('reuse');
      await reset(token).expect(200);
      const again = await reset(token, 'third-passphrase-for-tests-3').expect(410);
      expect(again.body.message).toBe('This link has already been used.');
      expect((await check(token)).body.data.status).toBe('used');
      await login('reuse', NEW).expect(200);
    });

    it('refuses an expired link', async () => {
      const token = await resetLink('late');
      await expire(token, 'reset');
      expect((await reset(token).expect(410)).body.message).toBe('This link has expired.');
      expect((await check(token)).body.data.status).toBe('expired');
      await login('late', OLD).expect(200);
    });

    it('cancels an earlier link when a new one is requested', async () => {
      const first = await resetLink('twice');
      await forgot(address('twice'));
      const second = linkToken('reset-password');
      await reset(first).expect(410);
      await reset(second).expect(200);
    });

    it('keeps the link usable after a weak password', async () => {
      const token = await resetLink('weak');
      const res = await reset(token, 'short').expect(400);
      expect(res.body.errorSources[0].path).toBe('password');
      await reset(token).expect(200);
    });

    it('refuses a link once the user is deactivated', async () => {
      const token = await resetLink('removed');
      await box.use(tenant);
      await box.tx.user.updateMany({ where: { email: address('removed') }, data: { status: 'deactivated' } });
      await reset(token).expect(404);
      expect((await check(token)).body.data).toEqual({ status: 'invalid' });
    });

    it('refuses unknown links and an invite link', async () => {
      await reset('x'.repeat(43)).expect(404);
      expect((await check('x'.repeat(43)).expect(200)).body.data).toEqual({ status: 'invalid' });
      const { token } = await inviteLink('crossed');
      await reset(token).expect(404);
      await check(token, 'nonsense').expect(400);
    });
  });

  describe('accept invite', () => {
    it('activates the account, signs in and lasts 7 days', async () => {
      const { token, id } = await inviteLink('joiner');
      await box.use(tenant);
      const row = await box.tx.inviteToken.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
      expect(Math.round((row.expiresAt.getTime() - row.createdAt.getTime()) / 3_600_000)).toBe(168);
      expect((await check(token, 'invite')).body.data.status).toBe('valid');
      const res = await accept(token).expect(200);
      expect(res.body.data.user).toMatchObject({ _id: id, name: 'New Person', status: 'active' });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
      await server().get('/api/auth/me').set('Cookie', String(res.headers['set-cookie']).split(';')[0]).expect(200);
      await login('joiner', NEW).expect(200);
    });

    it('refuses a reused link', async () => {
      const { token } = await inviteLink('once');
      await accept(token).expect(200);
      const again = await accept(token, { password: 'another-passphrase-for-tests-4' }).expect(410);
      expect(again.headers['set-cookie']).toBeUndefined();
      expect((await check(token, 'invite')).body.data.status).toBe('used');
    });

    it('refuses an expired link', async () => {
      const { token } = await inviteLink('slow');
      await expire(token, 'invite');
      expect((await accept(token).expect(410)).body.message).toBe('This link has expired.');
      await login('slow', NEW).expect(401);
    });

    it('requires a name and a strong password', async () => {
      const { token } = await inviteLink('careless');
      await accept(token, { name: '   ' }).expect(400);
      await accept(token, { password: 'password1234' }).expect(400);
      await accept(token, { role: 'org_admin' }).expect(400);
      await accept(token).expect(200);
    });

    it('is refused while the organisation is suspended', async () => {
      const { token } = await inviteLink('paused');
      await box.use(platform);
      await box.tx.organisation.update({ where: { id: orgId }, data: { status: 'suspended' } });
      await accept(token).expect(403);
      await box.use(platform);
      await box.tx.organisation.update({ where: { id: orgId }, data: { status: 'active' } });
      await accept(token).expect(200);
    });
  });
});
