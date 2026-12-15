/** Dashboard, reports and PDF, landlord share links and the audit viewer (tasks 6.1 to 6.5). */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import request from 'supertest';
import { todayInTimezone } from '../src/modules/status/status.engine';
import { ORIGIN, PDF, Session, startApp } from './support/app';

describe('know, act, prove (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  const today = todayInTimezone();
  const inDays = (days: number) => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
  const types: Record<string, string> = {};
  let propertyId: string;
  let quietId: string;

  const binary = async (url: string) =>
    (
      await request(t.server())
        .get(new URL(url).pathname)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200)
    ).body as Buffer;

  const upload = async (typeKey: string, issueDate: string, expiryDate: string) => {
    const rows = (await t.get(`/properties/${propertyId}/requirements`).expect(200)).body.data;
    const requirement = rows.find((r: { complianceTypeId: string }) => r.complianceTypeId === types[typeKey]);
    await t.multipart('/certificates').field('requirementId', requirement._id).field('issueDate', issueDate).field('expiryDate', expiryDate).attach('file', PDF, `${typeKey}.pdf`).expect(201);
  };

  const action = async (overrides: object = {}) =>
    (
      await t
        .post('/actions', { propertyId, title: 'Work item', source: 'manual', priority: 'medium', ownerId: t.ids.manager, dueDate: inDays(20), ...overrides })
        .expect(201)
    ).body.data;

  const finish = async (id: string) => {
    await t.post(`/actions/${id}/request-verification`, { method: 'confirmation', note: 'Done on site' }).expect(200);
    await t.post(`/actions/${id}/verify`, { decision: 'accept', summary: 'Checked', acceptedEvidenceIds: [] }).expect(200);
  };

  beforeAll(async () => {
    t = await startApp();
    // Only this test's document types apply, so the figures can be worked out by hand. Rolled back afterwards.
    await t.box.use({ scope: 'platform' });
    await t.box.tx.complianceType.updateMany({ where: { orgId: null }, data: { active: false } });
    for (const [key, affectsRag] of [['VALID', true], ['LATE', true], ['SOON', true], ['GONE', true], ['QUIET', false]] as const) {
      types[key] = (
        await t
          .post('/compliance-types', { name: `Doc ${key}`, code: `${key}_${t.run}`, applicableTo: ['commercial'], storeOnly: false, defaultRenewalMonths: 12, affectsRag })
          .expect(201)
      ).body.data._id;
    }
    propertyId = (await t.property({ type: 'commercial', name: 'Busy Block' }))._id;
    quietId = (await t.property({ type: 'residential', name: 'Quiet House' }))._id;
    await upload('VALID', inDays(-30), inDays(300));
    await upload('LATE', inDays(-400), inDays(-35));
    await upload('SOON', inDays(-340), inDays(25));
  });
  afterAll(async () => {
    await t?.close();
  });

  it('shows dashboard figures that match the hand calculation', async () => {
    await finish((await action({ title: 'Finished' }))._id);
    await action({ title: 'Late and urgent', priority: 'urgent', dueDate: inDays(-3) });
    const waiting = await action({ title: 'Waiting' });
    await t.post(`/actions/${waiting._id}/request-verification`, { method: 'confirmation', note: 'Done' }).expect(200);

    // Four tracked documents: valid and due soon are in date (2 of 4). Three actions: 1 closed (33%). Overall 42.
    const data = (await t.get('/dashboard', t.sessions.manager).expect(200)).body.data;
    expect(data.gauges).toEqual({ certificatesInDate: 50, actionsClosed: 33, overall: 42 });
    expect(data.kpis).toEqual({ certificatesInDate: 2, overdueItems: 2, openActions: 2, totalProperties: 2 });
    expect(data.urgentRequirements.map((r: { complianceTypeName: string; status: string }) => [r.complianceTypeName, r.status])).toEqual([
      ['Doc LATE', 'overdue'],
      ['Doc GONE', 'missing'],
      ['Doc SOON', 'due_soon'],
    ]);
    expect(data.openActions.map((a: { title: string }) => a.title)).toEqual(['Late and urgent', 'Waiting']);
    const busy = data.properties.find((p: { _id: string }) => p._id === propertyId);
    expect(busy).toMatchObject({ ragStatus: 'red', counts: { certificates: 3, overdue: 1, missing: 1, dueSoon: 1, openActions: 2, overdueActions: 1, urgentActions: 1 } });
    expect(data.properties.find((p: { _id: string }) => p._id === quietId)).toMatchObject({ ragStatus: 'green' });
    expect(JSON.stringify(data)).not.toMatch(/compliant|trends/i);

    const one = (await t.get(`/dashboard?propertyId=${quietId}`).expect(200)).body.data;
    expect(one.kpis).toEqual({ certificatesInDate: 0, overdueItems: 0, openActions: 0, totalProperties: 1 });
    await t.get(`/dashboard?propertyId=${propertyId}`, t.sessions.outsider).expect(404);
    expect((await t.get('/dashboard', t.sessions.outsider).expect(200)).body.data.kpis.totalProperties).toBe(0);
  });

  it('keeps a report unchanged after the records change, with a downloadable PDF', async () => {
    const first = (await t.post('/reports', { propertyId }).expect(201)).body.data;
    expect(first.reference).toMatch(new RegExp(`^ACT-REF\\d+-${today.replace(/-/g, '')}-01$`));
    expect(first.file).toMatchObject({ mimeType: 'application/pdf', scanStatus: 'clean' });
    expect(first.snapshot).toEqual({ rag: 'red', requirements: 5, overdue: 1, dueSoon: 1, missing: 1, openActions: 2 });
    const bytes = await binary((await t.get(`/reports/${first._id}/file`).expect(200)).body.data.url);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');

    await t.patch(`/properties/${propertyId}`, { name: 'Renamed Block' }).expect(200);
    await upload('GONE', inDays(-1), inDays(200));
    const again = (await t.get(`/reports/${first._id}`).expect(200)).body.data;
    expect(again.snapshotData).toEqual(first.snapshotData);
    expect(again.snapshot).toEqual(first.snapshot);
    expect(again.propertyName).toBe('Busy Block');
    expect(await binary((await t.get(`/reports/${first._id}/file`).expect(200)).body.data.url)).toEqual(bytes);

    const second = (await t.post('/reports', { propertyId }, t.sessions.manager).expect(201)).body.data;
    expect(second.reference.endsWith('-02')).toBe(true);
    expect(second.snapshot.missing).toBe(0);
    const list = (await t.get(`/reports?propertyId=${propertyId}`).expect(200)).body.data;
    expect(list.map((r: { _id: string }) => r._id)).toEqual([second._id, first._id]);
    expect(list[0].snapshotData).toBeUndefined();
    await t.get(`/reports/${first._id}`, t.sessions.outsider).expect(404);
    await t.get(`/reports/${first._id}/file`, t.sessions.outsider).expect(404);
    await t.post('/reports', { propertyId }, t.sessions.outsider).expect(404);
  });

  it('writes a long report across numbered pages', async () => {
    for (let i = 1; i <= 25; i += 1) {
      const made = await action({ title: `Long list item ${i}: replace and test the emergency lighting on the stairwell`, dueDate: inDays(i) });
      if (i <= 8) await finish(made._id);
    }
    const report = (await t.post('/reports', { propertyId }).expect(201)).body.data;
    const bytes = await binary((await t.get(`/reports/${report._id}/file`).expect(200)).body.data.url);
    expect((bytes.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(3);
    // Kept for reading by eye when asked: REPORT_SAMPLE=<path>.
    if (process.env.REPORT_SAMPLE) {
      await mkdir(dirname(process.env.REPORT_SAMPLE), { recursive: true });
      await writeFile(process.env.REPORT_SAMPLE, bytes);
    }
  });

  it('shares only the agreed fields, with password, expiry and revocation', async () => {
    const secret = await action({ title: 'Visible title', description: 'HIDDEN DESCRIPTION' });
    await t.post(`/actions/${secret._id}/updates`, { body: 'HIDDEN NOTE' }).expect(201);
    const path = `/properties/${propertyId}/share-links`;
    await t.post(path, { expiresAt: inDays(-1) }).expect(400);
    await t.post(path, { expiresAt: inDays(366) }).expect(400);
    await t.post(path, { expiresAt: inDays(5), password: 'short' }).expect(400);
    await t.post(path, { expiresAt: inDays(5) }, t.sessions.manager).expect(403);
    await t.post(path, { expiresAt: inDays(5) }, t.sessions.outsider).expect(404);

    const make = async (body: object) => {
      const res = await t.post(path, body).expect(201);
      return { link: res.body.data.shareLink, token: String(res.body.data.url).split('/').pop()! };
    };
    const open = (token: string, body: object = {}) => request(t.server()).post(`/api/public/share/${token}`).set('Origin', ORIGIN).send(body);

    const plain = await make({ expiresAt: today });
    const view = (await open(plain.token).expect(200)).body.data;
    expect(Object.keys(view).sort()).toEqual(['expiresAt', 'generatedAt', 'locality', 'openActions', 'organisationName', 'propertyName', 'rag', 'requirements'].sort());
    expect(view.locality).toBe('London, SW1A 1AA');
    expect(Object.keys(view.openActions[0]).sort()).toEqual(['dueDate', 'title']);
    for (const row of view.requirements) expect(Object.keys(row).every((k) => ['complianceTypeName', 'status', 'expiryDate'].includes(k))).toBe(true);
    const text = JSON.stringify(view);
    for (const hidden of ['HIDDEN', '1 Test Street', '.pdf', 'manager', t.ids.manager]) expect(text).not.toContain(hidden);
    await open('y'.repeat(43)).expect(404);

    const locked = await make({ expiresAt: inDays(5), password: 'open sesame 42' });
    const asked = await open(locked.token).expect(401);
    expect(asked.body.errorSources).toEqual([]);
    for (let i = 0; i < 5; i += 1) {
      const wrong = await open(locked.token, { password: 'wrong-guess' }).expect(401);
      expect(wrong.body.errorSources[0].path).toBe('password');
    }
    await open(locked.token, { password: 'open sesame 42' }).expect(429);
    const log = (await t.get(`/share-links/${locked.link._id}/accesses`).expect(200)).body.data;
    expect(log.map((a: { outcome: string }) => a.outcome)).toEqual(Array(5).fill('bad_password'));

    const good = await make({ expiresAt: inDays(5), password: 'open sesame 42' });
    await open(good.token, { password: 'open sesame 42' }).expect(200);

    await t.box.use({ scope: 'tenant', orgId: t.orgA });
    await t.box.tx.shareLink.update({ where: { id: good.link._id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await open(good.token).expect(410)).body.errorSources[0]).toEqual({ path: 'reason', message: 'expired' });

    await t.post(`/share-links/${plain.link._id}/revoke`, {}, t.sessions.outsider).expect(404);
    await t.post(`/share-links/${plain.link._id}/revoke`).expect(200);
    await t.post(`/share-links/${plain.link._id}/revoke`).expect(409);
    expect((await open(plain.token).expect(410)).body.errorSources[0].message).toBe('revoked');
    const plainLog = (await t.get(`/share-links/${plain.link._id}/accesses`).expect(200)).body.data;
    expect(plainLog.map((a: { outcome: string }) => a.outcome)).toEqual(['revoked', 'granted']);

    const archived = await make({ expiresAt: inDays(5) });
    await t.post(`/properties/${propertyId}/archive`).expect(200);
    expect((await open(archived.token).expect(410)).body.errorSources[0].message).toBe('unavailable');
    await t.post(path, { expiresAt: inDays(5) }).expect(409);
    await t.post(`/properties/${propertyId}/restore`).expect(200);
  });

  it('lets an Org Admin read the own audit log, and nobody else’s', async () => {
    const events = async (query: string, s?: Session) => (await t.get(`/audit-events${query}`, s).expect(200)).body;
    const mine = await events('?limit=500');
    expect(mine.data.every((e: { orgId: string }) => e.orgId === t.orgA)).toBe(true);
    const verbs = new Set(mine.data.map((e: { action: string }) => e.action));
    for (const verb of ['export', 'share', 'download', 'revoke', 'update', 'create']) expect(verbs).toContain(verb);
    expect(mine.data.some((e: { before?: object; after?: object }) => e.before && e.after)).toBe(true);

    const filtered = await events('?entityType=share_link&action=revoke&limit=1');
    expect(filtered.data).toHaveLength(1);
    expect(filtered.meta).toMatchObject({ page: 1, limit: 1, total: 1 });
    expect((await events(`?actorId=${t.ids.manager}&entityType=report`)).data.length).toBeGreaterThan(0);
    expect((await events('?search=share link')).data.length).toBeGreaterThan(0);
    expect((await events(`?to=${inDays(-2)}`)).data).toEqual([]);
    await t.get('/audit-events?action=explode').expect(400);

    await t.get('/audit-events', t.sessions.manager).expect(403);
    const theirs = await events(`?limit=500&orgId=${t.orgA}`, t.sessions.outsider);
    expect(theirs.data.every((e: { orgId: string }) => e.orgId === t.orgB)).toBe(true);

    const support = await events(`?limit=500&orgId=${t.orgA}`, t.sessions.platform);
    const kinds = new Set(support.data.map((e: { entityType: string }) => e.entityType));
    expect([...kinds].every((k) => ['organisation', 'user', 'session', 'compliance_type'].includes(k as string))).toBe(true);
    expect(kinds.size).toBeGreaterThan(0);
  });
});
