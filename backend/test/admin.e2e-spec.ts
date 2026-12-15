/** Platform console: organisations, suspension, seat limits, global catalogue, support audit view (task 7.6). */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import request from 'supertest';
import { EMAIL_TRANSPORT, TestTransport } from '../src/modules/email/transport';
import { ORIGIN, startApp } from './support/app';

describe('Platform admin (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let mail: TestTransport;

  beforeAll(async () => {
    t = await startApp();
    mail = t.app.get<TestTransport>(EMAIL_TRANSPORT);
  });
  afterAll(async () => {
    await t?.close();
  });

  const platform = () => t.sessions.platform;
  const anonymous = (path: string, body: object) => request(t.server()).post(`/api${path}`).set('Origin', ORIGIN).send(body);
  const input = (name: string) => ({
    name,
    email: `office-${t.run}@x.test`,
    address: { line1: '2 High Street', city: 'Leeds', postcode: 'ls1 1aa' },
    adminName: 'First Admin',
    adminEmail: `First-${t.run}@x.test`,
  });

  it('creates an organisation whose first admin can accept the invitation and sign in', async () => {
    mail.outbox.length = 0;
    const created = (await t.post('/admin/organisations', input(`New Estates ${t.run}`), platform()).expect(201)).body.data;
    expect(created).toMatchObject({
      inviteSent: true,
      organisation: { status: 'active', seatLimit: 15, activeUsers: 1, propertyCount: 0, address: { postcode: 'LS1 1AA' }, settings: { reminderThresholds: [90, 60, 30, 14, 7] } },
      adminUser: { role: 'org_admin', status: 'invited', email: `first-${t.run}@x.test` },
    });
    await t.idle();
    const token = /\/accept-invite\/([\w-]{43})/.exec(mail.outbox[0].text)![1];
    await anonymous('/auth/accept-invite', { token, name: 'First Admin', password: 'a-long-unusual-phrase-91' }).expect(200);

    await t.post('/admin/organisations', input('Duplicate'), platform()).expect(400);
    await t.post('/admin/organisations', { ...input('Bad'), adminEmail: 'bad-pc@x.test', address: { line1: '1', city: 'X', postcode: 'nope' } }, platform()).expect(400);
    await t.post('/admin/organisations', { ...input('Seats'), adminEmail: 'seats@x.test', seatLimit: 501 }, platform()).expect(400);
    await t.post('/admin/organisations', input('Nope')).expect(403);
    await t.get('/admin/organisations').expect(403);

    const found = (await t.get(`/admin/organisations?search=new estates ${t.run}`, platform()).expect(200)).body.data;
    expect(found).toHaveLength(1);
    expect(found[0].adminEmail).toBe(`first-${t.run}@x.test`);
  });

  it('shows counts but no customer property data', async () => {
    await t.property({ reference: 'SECRET-1', name: 'Private Court' });
    const all = (await t.get('/admin/organisations', platform()).expect(200)).body.data;
    const mine = all.find((o: { _id: string }) => o._id === t.orgA);
    expect(mine).toMatchObject({ activeUsers: 2, propertyCount: 1 });
    expect(JSON.stringify(all)).not.toContain('Private Court');

    for (const path of ['/properties', '/certificates', '/actions', '/reports', '/dashboard', '/imports']) await t.get(path, platform()).expect(403);
    const events = (await t.get(`/audit-events?orgId=${t.orgA}&limit=500`, platform()).expect(200)).body.data;
    expect(events.every((e: { entityType: string }) => ['organisation', 'user', 'session', 'compliance_type'].includes(e.entityType))).toBe(true);
    expect(JSON.stringify(events)).not.toContain('Private Court');

    // Even a direct query in platform scope returns nothing.
    await t.box.use({ scope: 'platform' });
    expect(await t.box.tx.property.count()).toBe(0);
  });

  it('suspends and reactivates an organisation', async () => {
    await t.patch(`/admin/organisations/${t.orgB}`, { status: 'suspended' }, platform()).expect(200);
    await t.get('/properties', t.sessions.outsider).expect(401);
    const login = () => anonymous('/auth/login', { email: `outsider-${t.run}@x.test`, password: 'correct-horse-battery-42' });
    await login().expect(403);
    await t.get('/properties').expect(200);

    const back = (await t.patch(`/admin/organisations/${t.orgB}`, { status: 'active' }, platform()).expect(200)).body.data;
    expect(back.status).toBe('active');
    await login().expect(200);
    // The old session stays signed out.
    await t.get('/properties', t.sessions.outsider).expect(401);

    const trail = (await t.get(`/audit-events?orgId=${t.orgB}&entityType=organisation`, platform()).expect(200)).body.data;
    expect(trail.map((e: { summary: string }) => e.summary.split(' ')[0])).toEqual(expect.arrayContaining(['Suspended', 'Reactivated']));
  });

  it('changes seat limits, never below the seats in use', async () => {
    await t.patch(`/admin/organisations/${t.orgA}`, { seatLimit: 1 }, platform()).expect(409);
    expect((await t.patch(`/admin/organisations/${t.orgA}`, { seatLimit: 2 }, platform()).expect(200)).body.data.seatLimit).toBe(2);
    await t.post('/team/invite', { name: 'Extra', email: `extra-${t.run}@x.test`, role: 'manager' }).expect(409);
    await t.patch(`/admin/organisations/${t.orgA}`, {}, platform()).expect(400);
    await t.patch(`/admin/organisations/${t.orgA}`, { seatLimit: 0 }, platform()).expect(400);
    await t.patch('/admin/organisations/not-an-id', { seatLimit: 3 }, platform()).expect(404);
    await t.patch(`/admin/organisations/${t.ids.admin}`, { seatLimit: 3 }, platform()).expect(404);
    await t.patch(`/admin/organisations/${t.orgA}`, { seatLimit: 20 }).expect(403);
  });

  it('manages the global catalogue without colliding with an organisation code', async () => {
    const type = (code: string) => ({ name: `Type ${code}`, code, applicableTo: ['residential'], storeOnly: true });
    await t.post('/compliance-types', type(`OWN_${t.run}`)).expect(201);
    await t.post('/compliance-types', type(`own_${t.run}`), platform()).expect(400);
    await t.post('/compliance-types', type(`GLOBAL_${t.run}`), platform()).expect(201);
    await t.idle();
    await t.post('/compliance-types', type(`GLOBAL_${t.run}`)).expect(400);
  });
});
