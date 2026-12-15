/** Reminder job, assignment and overdue emails, preferences, unsubscribe and delivery log (tasks 7.4, 7.5). */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import request from 'supertest';
import { addMonths } from '../src/modules/certificates/expiry';
import { EMAIL_TRANSPORT, PermanentEmailError, TestTransport } from '../src/modules/email/transport';
import { ReminderService } from '../src/modules/notifications/reminder.service';
import { todayInTimezone } from '../src/modules/status/status.engine';
import { ORIGIN, startApp } from './support/app';

const plusDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);

describe('Reminders and notifications (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let mail: TestTransport;
  let reminders: ReminderService;
  const today = todayInTimezone('Europe/London');
  const address = (who: string) => `${who}-${t.run}@x.test`;

  beforeAll(async () => {
    t = await startApp();
    mail = t.app.get<TestTransport>(EMAIL_TRANSPORT);
    reminders = t.app.get(ReminderService);
    await t.box.use({ scope: 'platform' });
    await t.box.tx.complianceType.updateMany({ where: { orgId: null }, data: { active: false } });
    await t.post('/compliance-types', { name: 'Gas Check', code: `GAS_${t.run}`, applicableTo: ['commercial'], storeOnly: false, defaultRenewalMonths: 12 }).expect(201);
  });
  afterAll(async () => {
    await t?.close();
  });

  /** A property run by the manager, with a current certificate expiring on `expiry`. */
  async function certificate(reference: string, expiry: string) {
    const property = await t.property({ reference, name: `House ${reference}`, type: 'commercial', managerId: t.ids.manager });
    const csv = `Property Ref,Compliance Code,Issue Date,Expiry Date\n${reference},GAS_${t.run},${addMonths(today, -1)},${expiry}`;
    const seen = (await t.post('/imports/certificates/preview', { fileName: 'c.csv', csvText: csv, dateFormat: 'yyyy-mm-dd' }).expect(200)).body.data;
    await t.post('/imports/certificates/commit', { importId: seen.importId }).expect(201);
    const [row] = (await t.get(`/certificates?propertyId=${property._id}`).expect(200)).body.data;
    return { propertyId: property._id, certificateId: row._id as string };
  }

  /** Runs the job at noon UTC on `day` and returns what was sent to this test's users. */
  async function runOn(day: string, hour = '12') {
    await t.idle();
    mail.outbox.length = 0;
    await reminders.run(new Date(`${day}T${hour}:00:00Z`));
    return mail.outbox.filter((m) => m.to.includes(t.run)).map((m) => ({ ...m }));
  }

  const recipients = (sent: { to: string }[]) => sent.map((m) => m.to).sort();

  async function logRows(entityId: string) {
    await t.box.use({ scope: 'tenant', orgId: t.orgA });
    return t.box.tx.notificationLog.findMany({ where: { entityId }, orderBy: { createdAt: 'asc' } });
  }

  it('sends each threshold once, to the manager and the admins, from the morning in the local timezone', async () => {
    const expiry = plusDays(today, 120);
    const { certificateId, propertyId } = await certificate('REM-1', expiry);
    const both = [address('admin'), address('manager')];

    expect(await runOn(plusDays(expiry, -91))).toEqual([]);
    expect(await runOn(plusDays(expiry, -90), '05')).toEqual([]);

    const first = await runOn(plusDays(expiry, -90));
    expect(recipients(first)).toEqual(both);
    expect(first[0].subject).toBe('Gas Check for House REM-1 expires in 90 days');
    expect(first[0].text).toContain(`/properties/${propertyId}`);
    expect(first[0].text).toMatch(/Stop reminder emails: http\S+\/unsubscribe\//);
    expect(await runOn(plusDays(expiry, -90))).toEqual([]);

    // Between thresholds nothing is repeated.
    expect(await runOn(plusDays(expiry, -75))).toEqual([]);
    for (const days of [60, 30, 14, 7]) {
      expect(recipients(await runOn(plusDays(expiry, -days)))).toEqual(both);
      expect(await runOn(plusDays(expiry, -days))).toEqual([]);
    }
    // "On expiry day" is not in anybody's default schedule, and expired certificates send nothing.
    expect(await runOn(expiry)).toEqual([]);
    expect(await runOn(plusDays(expiry, 3))).toEqual([]);

    const rows = await logRows(certificateId);
    expect(rows).toHaveLength(10);
    expect([...new Set(rows.map((r) => r.threshold))].sort((a, b) => b! - a!)).toEqual([90, 60, 30, 14, 7]);
    expect(rows.every((r) => r.status === 'sent' && r.sentAt)).toBe(true);
  });

  it('catches up with one reminder only, and skips what should not be reminded', async () => {
    const expiry = plusDays(today, 200);
    const late = await certificate('REM-2', expiry);
    const sent = await runOn(plusDays(expiry, -10));
    expect(sent.filter((m) => m.subject.includes('REM-2'))).toHaveLength(2);
    expect((await logRows(late.certificateId)).map((r) => r.threshold)).toEqual([14, 14]);

    await t.post(`/properties/${late.propertyId}/archive`, {}).expect(200);
    expect((await runOn(plusDays(expiry, -7))).filter((m) => m.subject.includes('REM-2'))).toEqual([]);
    await t.post(`/properties/${late.propertyId}/restore`, {}).expect(200);

    const [requirement] = (await t.get(`/properties/${late.propertyId}/requirements`).expect(200)).body.data;
    await t.patch(`/requirements/${requirement._id}`, { applicability: 'not_applicable', naReason: 'No gas' }).expect(200);
    expect((await runOn(plusDays(expiry, -7))).filter((m) => m.subject.includes('REM-2'))).toEqual([]);
    await t.patch(`/requirements/${requirement._id}`, { applicability: 'applicable' }).expect(200);

    await t.box.use({ scope: 'platform' });
    await t.box.tx.organisation.update({ where: { id: t.orgA }, data: { status: 'suspended' } });
    expect(await runOn(plusDays(expiry, -7))).toEqual([]);
    await t.box.use({ scope: 'platform' });
    await t.box.tx.organisation.update({ where: { id: t.orgA }, data: { status: 'active' } });
    expect((await runOn(plusDays(expiry, -7))).filter((m) => m.subject.includes('REM-2'))).toHaveLength(2);
  });

  it('records a failure and tries that reminder again on a later run', async () => {
    const expiry = plusDays(today, 250);
    const { certificateId } = await certificate('REM-3', expiry);
    const spy = jest.spyOn(mail, 'send').mockRejectedValue(new PermanentEmailError('Provider is down.'));
    await t.idle();
    const failed = await reminders.run(new Date(`${plusDays(expiry, -60)}T12:00:00Z`));
    spy.mockRestore();
    expect(failed.failed).toBeGreaterThanOrEqual(2);
    expect((await logRows(certificateId)).map((r) => r.status)).toEqual(['failed', 'failed']);

    expect((await runOn(plusDays(expiry, -60))).filter((m) => m.subject.includes('REM-3'))).toHaveLength(2);
    const rows = await logRows(certificateId);
    expect(rows.map((r) => [r.status, r.attempts])).toEqual([['sent', 2], ['sent', 2]]);
  });

  it('emails assignments and overdue actions once, respecting preferences', async () => {
    const property = await t.property({ reference: 'REM-4', type: 'commercial' });
    const due = plusDays(today, 5);
    const body = { propertyId: property._id, title: 'Fix the door', source: 'manual', priority: 'high', ownerId: t.ids.manager, dueDate: due };
    mail.outbox.length = 0;
    const action = (await t.post('/actions', body).expect(201)).body.data;
    await t.idle();
    expect(mail.outbox.map((m) => [m.to, m.subject])).toEqual([[address('manager'), `Action ${action.reference} assigned to you`]]);

    // Nobody is told about work they gave to themselves.
    mail.outbox.length = 0;
    await t.patch(`/actions/${action._id}`, { ownerId: t.ids.admin }).expect(200);
    await t.idle();
    expect(mail.outbox).toEqual([]);
    await t.patch(`/actions/${action._id}`, { ownerId: t.ids.manager }).expect(200);
    await t.idle();
    expect(mail.outbox).toHaveLength(1);

    const overdue = (sent: { subject: string }[]) => sent.filter((m) => m.subject === `Action ${action.reference} is overdue`);
    expect(overdue(await runOn(due))).toEqual([]);
    expect(overdue(await runOn(plusDays(due, 1)))).toHaveLength(1);
    expect(overdue(await runOn(plusDays(due, 2)))).toEqual([]);

    await t.patch('/notifications/preferences', { overdueActions: false }, t.sessions.manager).expect(200);
    const second = (await t.post('/actions', { ...body, title: 'Second' }).expect(201)).body.data;
    expect((await runOn(plusDays(due, 1))).filter((m) => m.subject.includes(second.reference))).toEqual([]);
    await t.patch('/notifications/preferences', { overdueActions: true }, t.sessions.manager).expect(200);
  });

  it('lets a user choose days, including the expiry day, within the organisation schedule', async () => {
    const mine = () => t.get('/notifications/preferences', t.sessions.manager).expect(200);
    expect((await mine()).body.data).toEqual({ thresholds: [90, 60, 30, 14, 7], overdueActions: true, unsubscribed: false });
    await t.patch('/notifications/preferences', { thresholds: [0, 30, 30, 45] }, t.sessions.manager).expect(200);
    expect((await mine()).body.data.thresholds).toEqual([45, 30, 0]);
    await t.patch('/notifications/preferences', { thresholds: [-1] }, t.sessions.manager).expect(400);
    await t.patch('/notifications/preferences', { unsubscribed: 'yes' }, t.sessions.manager).expect(400);
    await t.get('/notifications/preferences', t.sessions.platform).expect(403);

    const expiry = plusDays(today, 300);
    await certificate('REM-5', expiry);
    const about = async (days: number) => recipients((await runOn(plusDays(expiry, -days))).filter((m) => m.subject.includes('REM-5')));
    expect(await about(60)).toEqual([address('admin')]);
    expect(await about(30)).toEqual([address('admin'), address('manager')]);
    expect(await about(0)).toEqual([address('admin'), address('manager')]);
    await t.patch('/notifications/preferences', { thresholds: [90, 60, 30, 14, 7] }, t.sessions.manager).expect(200);
  });

  it('stops reminders after the unsubscribe link, while invites and password resets still send', async () => {
    const expiry = plusDays(today, 330);
    await certificate('REM-6', expiry);
    const first = await runOn(plusDays(expiry, -90));
    const link = /\/unsubscribe\/(\S+)/.exec(first.find((m) => m.to === address('manager') && m.subject.includes('REM-6'))!.text)![1];

    const follow = (token: string) => request(t.server()).post(`/api/public/unsubscribe/${token}`).set('Origin', ORIGIN);
    await follow(`${link.slice(0, -2)}xx`).expect(404);
    await follow('nonsense').expect(404);
    await follow(link).expect(200);
    await follow(link).expect(200);
    expect((await t.get('/notifications/preferences', t.sessions.manager).expect(200)).body.data.unsubscribed).toBe(true);

    expect(recipients((await runOn(plusDays(expiry, -60))).filter((m) => m.to === address('manager')))).toEqual([]);

    mail.outbox.length = 0;
    await request(t.server()).post('/api/auth/forgot-password').set('Origin', ORIGIN).send({ email: address('manager') }).expect(200);
    await t.post('/team/invite', { name: 'New Person', email: address('new'), role: 'manager' }).expect(201);
    await t.idle();
    expect(recipients(mail.outbox)).toEqual([address('manager'), address('new')]);

    await t.box.use({ scope: 'tenant', orgId: t.orgA });
    expect(await t.box.tx.auditLog.count({ where: { entityType: 'user', entityId: t.ids.manager, summary: { contains: 'Unsubscribed' } } })).toBe(1);
  });

  it('shows the delivery log to Org Admins of that organisation only', async () => {
    const res = (await t.get('/notifications/log?type=cert_expiry&status=sent&limit=5').expect(200)).body;
    expect(res.data).toHaveLength(5);
    expect(res.meta.total).toBeGreaterThan(5);
    expect(res.data[0]).toMatchObject({ type: 'cert_expiry', status: 'sent', entityType: 'certificate' });
    expect(res.data[0]).not.toHaveProperty('dedupeKey');
    expect((await t.get('/notifications/log', t.sessions.outsider).expect(200)).body.data).toEqual([]);
    await t.get('/notifications/log', t.sessions.manager).expect(403);
    await t.get('/notifications/log?type=nonsense').expect(400);
  });
});
