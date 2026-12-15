/** Team and organisation settings (task 3.6) against a real database; rolled back at the end. */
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
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { EMAIL_TRANSPORT, TestTransport } from '../src/modules/email/transport';
import { openSandbox } from './support/sandbox';

const PASSWORD = 'correct-horse-battery-42';
const ORIGIN = new URL(process.env.APP_URL ?? 'http://localhost:3000').origin;

type Who = 'admin' | 'manager' | 'platform';
interface Session {
  cookie: string;
  csrf: string;
}

describe('team and settings', () => {
  let box: Awaited<ReturnType<typeof openSandbox>>;
  let app: NestExpressApplication;
  const mail = new TestTransport();
  const orgId = randomUUID();
  const otherId = randomUUID();
  const run = randomUUID().slice(0, 8);
  const address = (who: string) => `${who}-${run}@x.test`;
  const tenant = { scope: 'tenant' as const, orgId };
  const ids: Record<string, string> = {};
  const as = {} as Record<Who, Session>;
  let passwordHash: string;

  const server = () => app.getHttpServer();
  const idle = () => app.get(BackgroundTasks).idle();

  async function signIn(who: string): Promise<Session> {
    const res = await request(server()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: address(who), password: PASSWORD }).expect(200);
    const cookie = String(res.headers['set-cookie']).split(';')[0];
    const csrf = (await request(server()).get('/api/auth/csrf').set('Cookie', cookie).expect(200)).body.data.csrfToken;
    return { cookie, csrf };
  }
  const get = (path: string, s: Session) => request(server()).get(`/api${path}`).set('Cookie', s.cookie);
  const send = (method: 'post' | 'patch', path: string, s: Session, body: object = {}) =>
    request(server())[method](`/api${path}`).set('Cookie', s.cookie).set('X-CSRF-Token', s.csrf).send(body);
  const invite = (name: string, extra: object = {}, s = as.admin) => send('post', '/team/invite', s, { name, email: address(name), role: 'manager', ...extra });

  async function addUser(who: string, role: 'org_admin' | 'manager' | 'platform_admin', org: string | null, status: 'active' | 'deactivated' = 'active') {
    await box.use(org ? { scope: 'tenant', orgId: org } : { scope: 'platform' });
    ids[who] = (await box.tx.user.create({ data: { orgId: org, name: who, email: address(who), role, status, passwordHash, notificationPrefs: {} } })).id;
  }
  async function seats(limit: number) {
    await box.use({ scope: 'platform' });
    await box.tx.organisation.update({ where: { id: orgId }, data: { seatLimit: limit } });
  }

  beforeAll(async () => {
    box = await openSandbox();
    passwordHash = await hashPassword(PASSWORD);
    await box.use({ scope: 'platform' });
    for (const id of [orgId, otherId]) {
      await box.tx.organisation.create({ data: { id, name: `Org ${id.slice(0, 4)}`, email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 20 } });
    }
    await addUser('admin', 'org_admin', orgId);
    await addUser('manager', 'manager', orgId);
    await addUser('outsider', 'org_admin', otherId);
    await addUser('platform', 'platform_admin', null);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(box.prisma)
      .overrideProvider(EMAIL_TRANSPORT).useValue(mail)
      .overrideProvider(RateLimiter).useValue({ hit: () => null })
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    for (const who of ['admin', 'manager', 'platform'] as const) as[who] = await signIn(who);
  });

  afterAll(async () => {
    await app?.close();
    await box?.close();
  });

  beforeEach(async () => {
    mail.outbox.length = 0;
    await seats(20);
  });

  describe('a manager gets 403', () => {
    it.each([
      ['get', '/team', {}],
      ['post', '/team/invite', { name: 'x', email: 'x@x.test', role: 'org_admin' }],
      ['patch', '/team/ID', { role: 'org_admin' }],
      ['post', '/team/ID/resend-invite', {}],
      ['patch', '/settings/organisation', { name: 'Taken over' }],
      ['patch', '/settings/notifications', { dueSoonDays: 5 }],
    ] as const)('%s %s', async (method, path, body) => {
      const url = path.replace('ID', ids.manager);
      const res = method === 'get' ? await get(url, as.manager) : await send(method, url, as.manager, body);
      expect(res.status).toBe(403);
    });

    it('but may read settings and the people picker', async () => {
      await get('/settings/organisation', as.manager).expect(200);
      await get('/settings/notifications', as.manager).expect(200);
      const res = await get('/team?status=active', as.manager).expect(200);
      expect(res.body.data.map((u: { email: string }) => u.email).sort()).toEqual([address('admin'), address('manager')]);
    });

    it('and a platform administrator has no team of their own', async () => {
      await get('/team', as.platform).expect(403);
      await get('/settings/organisation', as.platform).expect(403);
    });
  });

  describe('invitations and seats', () => {
    it('invites, sends the link and lets the person join', async () => {
      const res = await invite('joiner', { email: address('joiner').toUpperCase() }).expect(201);
      expect(res.body.data).toMatchObject({ email: address('joiner'), status: 'invited', role: 'manager', orgId });
      await idle();
      expect(mail.outbox.map((m) => m.to)).toEqual([address('joiner')]);
      const token = /\/accept-invite\/([\w-]{43})/.exec(mail.outbox[0].text)![1];
      await request(server()).post('/api/auth/accept-invite').set('Origin', ORIGIN).send({ token, name: 'Joined', password: PASSWORD }).expect(200);
    });

    it('refuses an invitation over the seat limit', async () => {
      await box.use(tenant);
      const used = await box.tx.user.count({ where: { status: { not: 'deactivated' } } });
      await seats(used + 1);
      await invite('last-seat').expect(201);
      const res = await invite('one-too-many').expect(409);
      expect(res.body.message).toBe(`All ${used + 1} seats are in use. Deactivate a user first.`);
      await idle();
      await box.use(tenant);
      expect(await box.tx.user.count({ where: { email: address('one-too-many') } })).toBe(0);
      expect(mail.outbox.map((m) => m.to)).toEqual([address('last-seat')]);
    });

    it('frees a seat on deactivation and needs one to reactivate', async () => {
      await addUser('rejoin', 'manager', orgId);
      await send('patch', `/team/${ids.rejoin}`, as.admin, { status: 'deactivated' }).expect(200);
      const { activeCount } = (await get('/team', as.admin).expect(200)).body.data;
      await seats(activeCount);
      await send('patch', `/team/${ids.rejoin}`, as.admin, { status: 'active' }).expect(409);
      await seats(activeCount + 1);
      const res = await send('patch', `/team/${ids.rejoin}`, as.admin, { status: 'active' }).expect(200);
      expect(res.body.data.status).toBe('active');
    });

    it.each(['manager', 'outsider'])('refuses an email already used (%s)', async (who) => {
      const res = await send('post', '/team/invite', as.admin, { name: 'x', email: address(who), role: 'manager' }).expect(400);
      expect(res.body.errorSources).toEqual([{ path: 'email', message: 'That email address is already in use.' }]);
    });

    it('cannot invite a platform administrator or choose the organisation', async () => {
      await invite('sneaky', { role: 'platform_admin' }).expect(400);
      await invite('sneaky', { orgId: otherId }).expect(400);
    });

    it('resends with a new link and cancels the old one', async () => {
      const { body } = await invite('slow').expect(201);
      await idle();
      const first = /\/accept-invite\/([\w-]{43})/.exec(mail.outbox[0].text)![1];
      await send('post', `/team/${body.data._id}/resend-invite`, as.admin).expect(200);
      await idle();
      expect(mail.outbox).toHaveLength(2);
      expect((await request(server()).get(`/api/auth/tokens/${first}?type=invite`)).body.data.status).toBe('used');
      await send('post', `/team/${ids.manager}/resend-invite`, as.admin).expect(409);
    });

    it('cannot force an invited person active, and a never-joined person returns to invited', async () => {
      const id = (await invite('pending').expect(201)).body.data._id;
      await send('patch', `/team/${id}`, as.admin, { status: 'active' }).expect(409);
      await send('patch', `/team/${id}`, as.admin, { status: 'deactivated' }).expect(200);
      await idle();
      mail.outbox.length = 0;
      const res = await send('patch', `/team/${id}`, as.admin, { status: 'active' }).expect(200);
      expect(res.body.data.status).toBe('invited');
      await idle();
      expect(mail.outbox).toHaveLength(1);
    });
  });

  describe('roles and access', () => {
    it('ends a deactivated user’s access at once', async () => {
      await addUser('leaver', 'manager', orgId);
      const leaver = await signIn('leaver');
      await get('/settings/organisation', leaver).expect(200);
      await send('patch', `/team/${ids.leaver}`, as.admin, { status: 'deactivated' }).expect(200);
      await get('/settings/organisation', leaver).expect(401);
      await request(server()).post('/api/auth/login').set('Origin', ORIGIN).send({ email: address('leaver'), password: PASSWORD }).expect(401);
      // Reactivation does not bring the old session back.
      await send('patch', `/team/${ids.leaver}`, as.admin, { status: 'active' }).expect(200);
      await get('/settings/organisation', leaver).expect(401);
    });

    it('applies a role change to an open session', async () => {
      await addUser('rising', 'manager', orgId);
      const rising = await signIn('rising');
      await get('/team', rising).expect(403);
      await send('patch', `/team/${ids.rising}`, as.admin, { role: 'org_admin' }).expect(200);
      await get('/team', rising).expect(200);
      await send('patch', `/team/${ids.rising}`, as.admin, { role: 'manager' }).expect(200);
      await get('/team', rising).expect(403);
    });

    it('keeps at least one active Org Admin', async () => {
      await send('patch', `/team/${ids.admin}`, as.admin, { role: 'manager' }).expect(409);
      await send('patch', `/team/${ids.admin}`, as.admin, { status: 'deactivated' }).expect(409);
      await get('/team', as.admin).expect(200);
    });

    it('cannot see or change another organisation’s people', async () => {
      await send('patch', `/team/${ids.outsider}`, as.admin, { status: 'deactivated' }).expect(404);
      await send('post', `/team/${ids.outsider}/resend-invite`, as.admin).expect(404);
      await send('patch', `/team/${ids.platform}`, as.admin, { status: 'deactivated' }).expect(404);
      await send('patch', '/team/not-a-uuid', as.admin, {}).expect(404);
      const res = await get('/team', as.admin).expect(200);
      expect(JSON.stringify(res.body)).not.toContain(address('outsider'));
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|argon2/);
    });

    it('rejects null and unknown values', async () => {
      for (const body of [{ role: null }, { status: 'invited' }, { role: 'platform_admin' }, { seatLimit: 500 }]) {
        await send('patch', `/team/${ids.manager}`, as.admin, body).expect(400);
      }
    });
  });

  describe('organisation profile', () => {
    const patch = (body: object) => send('patch', '/settings/organisation', as.admin, body);

    it('saves the profile, address and time zone', async () => {
      const res = await patch({ name: '  New Name  ', phone: '0161 496 0000', timezone: 'Europe/Dublin', address: { line1: '2 Road', city: 'Leeds', postcode: 'ls1 4ap' } }).expect(200);
      expect(res.body.data).toMatchObject({ _id: orgId, name: 'New Name', address: { line1: '2 Road', city: 'Leeds', postcode: 'LS1 4AP' }, settings: { timezone: 'Europe/Dublin' } });
    });

    it.each([
      [{ name: '   ' }, 'name'],
      [{ name: null }, 'name'],
      [{ email: 'nonsense' }, 'email'],
      [{ timezone: 'Mars/Olympus' }, 'timezone'],
      [{ address: { line1: '1', city: 'L', postcode: 'NOPE' } }, 'address.postcode'],
      [{ seatLimit: 500 }, 'seatLimit'],
      [{ status: 'active' }, 'status'],
    ])('rejects %j', async (body, path) => {
      const res = await patch(body).expect(400);
      expect(res.body.errorSources.map((e: { path: string }) => e.path)).toContain(path);
    });

    it('changes only the signed-in organisation', async () => {
      await patch({ name: 'Mine only' }).expect(200);
      await box.use({ scope: 'platform' });
      expect((await box.tx.organisation.findUniqueOrThrow({ where: { id: otherId } })).name).not.toBe('Mine only');
    });
  });

  describe('reminder settings', () => {
    const patch = (body: object) => send('patch', '/settings/notifications', as.admin, body);

    it('saves the due-soon window, reminder days and recipients, tidied', async () => {
      const res = await patch({ dueSoonDays: 45, reminderThresholds: [7, 90, 30, 7, 0], reminderRecipients: ['Ops@X.test', 'ops@x.test'], timezone: 'Europe/London' }).expect(200);
      expect(res.body.data).toEqual({ dueSoonDays: 45, reminderThresholds: [90, 30, 7, 0], reminderRecipients: ['ops@x.test'], timezone: 'Europe/London' });
      expect((await get('/settings/notifications', as.manager)).body.data.dueSoonDays).toBe(45);
    });

    it.each([{ dueSoonDays: 0 }, { dueSoonDays: 366 }, { dueSoonDays: 1.5 }, { dueSoonDays: null }, { reminderThresholds: [-1] }, { reminderThresholds: [366] }, { reminderRecipients: ['bad'] }])(
      'rejects %j',
      async (body) => {
        await patch(body).expect(400);
      },
    );
  });
});
