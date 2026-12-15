/** Corrective actions, evidence, lifecycle and external secure links (tasks 5.1 to 5.5). */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import request from 'supertest';
import { todayInTimezone } from '../src/modules/status/status.engine';
import { RateLimiter } from '../src/modules/auth/rate-limit';
import { EMAIL_TRANSPORT, TestTransport } from '../src/modules/email/transport';
import { ORIGIN, PDF, PNG, Session, startApp } from './support/app';

const EICAR = Buffer.from('%PDF-1.7\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n');

describe('corrective actions (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let propertyId: string;
  const today = todayInTimezone();
  const inDays = (days: number) => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    t = await startApp();
    propertyId = (await t.property({ type: 'commercial' }))._id;
  });
  afterAll(async () => {
    await t?.close();
  });

  const input = (overrides: object = {}) => ({
    propertyId,
    title: 'Replace fire door closer',
    source: 'manual',
    priority: 'high',
    ownerId: t.ids.manager,
    dueDate: inDays(14),
    ...overrides,
  });
  const create = async (overrides: object = {}) => (await t.post('/actions', input(overrides)).expect(201)).body.data;
  const detail = async (id: string) => (await t.get(`/actions/${id}`).expect(200)).body.data;
  const attach = (path: string, s?: Session, description = 'Photo of the repair', bytes = PNG) =>
    t.multipart(path, s).field('description', description).attach('file', bytes, 'photo.png');

  const auditOf = async (id: string) => {
    await t.box.use({ scope: 'tenant', orgId: t.orgA });
    return t.box.tx.auditLog.findMany({ where: { entityType: 'action', entityId: id } });
  };

  it('creates, edits, filters and records every change on the timeline and in the audit log', async () => {
    const action = await create();
    expect(action).toMatchObject({ status: 'open', isOverdue: false, evidenceRequired: false, reopenCount: 0, attachments: [] });
    expect(action.reference).toMatch(/^ACT-\d{4}$/);

    await t.post('/actions', input({ ownerId: t.ids.outsider })).expect(400);
    await t.post('/actions', input({ title: ' ' })).expect(400);
    await t.post('/actions', input({ dueDate: '2026-13-01' })).expect(400);
    await t.post('/actions', input(), t.sessions.outsider).expect(400);
    await t.post('/actions', input({ certificateId: t.ids.admin })).expect(400);

    const noReason = await t.patch(`/actions/${action._id}`, { dueDate: inDays(30) }).expect(400);
    expect(noReason.body.errorSources[0].path).toBe('dueDateReason');
    await t.patch(`/actions/${action._id}`, { evidenceRequired: true }, t.sessions.manager).expect(403);

    const changed = await t
      .patch(`/actions/${action._id}`, { dueDate: inDays(-1), dueDateReason: 'Contractor booked', ownerId: t.ids.admin, priority: 'urgent' }, t.sessions.manager)
      .expect(200);
    expect(changed.body.data).toMatchObject({ dueDate: inDays(-1), isOverdue: true, ownerId: t.ids.admin, priority: 'urgent' });
    await t.patch(`/actions/${action._id}`, { priority: 'urgent' }).expect(200);

    await t.post(`/actions/${action._id}/updates`, { body: 'Started', status: 'in_progress' }, t.sessions.manager).expect(201);
    const seen = await detail(action._id);
    expect(seen.action).toMatchObject({ status: 'in_progress', ownerName: 'admin' });
    expect(seen.updates.map((u: { type: string }) => u.type)).toEqual(['created', 'due_date_changed', 'reassigned', 'note', 'status_change']);
    expect((await auditOf(action._id)).map((a) => a.action).sort()).toEqual(['create', 'update', 'update']);

    const list = async (query: string) => (await t.get(`/actions?propertyId=${propertyId}${query}`).expect(200)).body.data.map((a: { _id: string }) => a._id);
    expect(await list('&overdue=true')).toContain(action._id);
    expect(await list('&status=not_closed&priority=urgent')).toContain(action._id);
    expect(await list('&status=closed')).toEqual([]);
    expect(await list('&search=nothing-like-this')).toEqual([]);

    await t.get(`/actions/${action._id}`, t.sessions.outsider).expect(404);
    await t.patch(`/actions/${action._id}`, { title: 'x' }, t.sessions.outsider).expect(404);
    await t.get('/actions', t.sessions.platform).expect(403);
  });

  it('runs the lifecycle and refuses every forbidden transition', async () => {
    const action = await create({ evidenceRequired: true });
    const path = `/actions/${action._id}`;
    const accept = (ids: string[], s?: Session) => t.post(`${path}/verify`, { decision: 'accept', summary: 'Checked', acceptedEvidenceIds: ids }, s);

    await accept([]).expect(409);
    await t.post(`${path}/reopen`, { reason: 'x' }).expect(409);
    await t.post(`${path}/request-verification`, { method: 'confirmation', note: 'Done' }).expect(409);
    await t.post(`${path}/request-verification`, { method: 'evidence', note: 'Done' }).expect(409);

    await attach(`${path}/evidence`, t.sessions.manager, 'Bad file', EICAR).expect(400);
    await attach(`${path}/evidence`, t.sessions.manager, ' ').expect(400);
    const evidence = (await attach(`${path}/evidence`, t.sessions.manager).expect(201)).body.data;
    const attachment = (await attach(`${path}/attachments`).expect(201)).body.data;
    await t.post(`${path}/request-verification`, { method: 'evidence', note: ' ' }).expect(400);
    const sent = await t.post(`${path}/request-verification`, { method: 'evidence', note: 'Fitted today' }, t.sessions.manager).expect(200);
    expect(sent.body.data.completion).toMatchObject({ method: 'evidence', note: 'Fitted today', completedBy: t.ids.manager });
    await t.post(`${path}/request-verification`, { method: 'evidence', note: 'Again' }).expect(409);

    await accept([evidence._id], t.sessions.manager).expect(403);
    await t.post(`${path}/reopen`, { reason: 'x' }, t.sessions.manager).expect(403);
    await accept([]).expect(400);
    await accept([t.ids.admin]).expect(400);
    await t.post(`${path}/verify`, { decision: 'request_more', acceptedEvidenceIds: [] }).expect(400);
    const returned = await t.post(`${path}/verify`, { decision: 'request_more', reason: 'Closer photo', acceptedEvidenceIds: [] }).expect(200);
    expect(returned.body.data).toMatchObject({ status: 'in_progress' });
    expect(returned.body.data.completion).toBeUndefined();

    await t.post(`${path}/request-verification`, { method: 'evidence', note: 'Photo attached' }).expect(200);
    const closed = await accept([evidence._id]).expect(200);
    expect(closed.body.data).toMatchObject({ status: 'closed', closure: { verifiedBy: t.ids.admin, summary: 'Checked' } });
    expect((await detail(action._id)).evidence[0]).toMatchObject({ status: 'accepted', reviewedBy: { _id: t.ids.admin } });

    await attach(`${path}/evidence`).expect(409);
    await attach(`${path}/attachments`).expect(409);
    await t.patch(path, { title: 'x' }).expect(409);
    await t.post(`${path}/updates`, { body: 'x' }).expect(409);
    await t.post(`${path}/request-verification`, { method: 'evidence', note: 'x' }).expect(409);
    await accept([evidence._id]).expect(409);

    for (const fileId of [evidence.file._id, attachment.file._id]) {
      expect((await t.get(`${path}/files/${fileId}`).expect(200)).body.data.url).toContain('/api/files/');
    }
    await t.get(`${path}/files/${t.ids.admin}`).expect(404);

    const reopened = await t.post(`${path}/reopen`, { reason: 'Door sticks again' }).expect(200);
    expect(reopened.body.data).toMatchObject({ status: 'in_progress', reopenCount: 1 });
    expect(reopened.body.data.closure).toBeUndefined();
    const verbs = (await auditOf(action._id)).map((a) => a.action);
    expect(verbs.filter((v) => v === 'verify')).toHaveLength(1);
    expect(verbs.filter((v) => v === 'reopen')).toHaveLength(1);
    expect(verbs.filter((v) => v === 'download')).toHaveLength(2);

    const written = await create();
    await t.post(`/actions/${written._id}/request-verification`, { method: 'confirmation', note: 'Done on site' }, t.sessions.manager).expect(200);
    await t.post(`/actions/${written._id}/verify`, { decision: 'accept', summary: 'Seen', acceptedEvidenceIds: [] }).expect(200);
  });

  it('keeps archived properties read-only', async () => {
    const other = await t.property({ type: 'commercial' });
    const action = await create({ propertyId: other._id });
    await t.post(`/properties/${other._id}/archive`).expect(200);
    await t.post('/actions', input({ propertyId: other._id })).expect(409);
    await t.patch(`/actions/${action._id}`, { title: 'x' }).expect(409);
    await t.post(`/actions/${action._id}/updates`, { body: 'x' }).expect(409);
    const ids = (await t.get('/actions?limit=500').expect(200)).body.data.map((a: { _id: string }) => a._id);
    expect(ids).not.toContain(action._id);
  });

  describe('external links', () => {
    const outbox = () => t.app.get<TestTransport>(EMAIL_TRANSPORT).outbox;
    const contact = (overrides: object = {}) => ({
      name: 'Mark Ellis', email: 'MARK@contractor.test', role: 'contractor', company: 'Northfield', message: 'Please fix', days: 7, allowEvidence: false,
      ...overrides,
    });
    const send = async (actionId: string, overrides: object = {}) => {
      const res = await t.post(`/actions/${actionId}/external-links`, contact(overrides)).expect(201);
      await t.idle();
      const { link, url } = res.body.data;
      return { link, url, token: String(url).split('/').pop()! };
    };
    const visit = (token: string, suffix = '') => request(t.server()).get(`/api/public/action-links/${token}${suffix}`);
    const publicPost = (token: string, suffix: string) => request(t.server()).post(`/api/public/action-links/${token}/${suffix}`).set('Origin', ORIGIN);

    it('sends by email, stores only a hash, and refuses expired, withdrawn and unknown links', async () => {
      const action = await create();
      await t.post(`/actions/${action._id}/external-links`, contact({ days: 91 })).expect(400);
      await t.post(`/actions/${action._id}/external-links`, contact({ days: 0 })).expect(400);
      await t.post(`/actions/${action._id}/external-links`, contact({ email: 'nope' })).expect(400);
      await t.post(`/actions/${action._id}/external-links`, contact(), t.sessions.outsider).expect(404);

      const { link, token, url } = await send(action._id);
      expect(url).toContain('/action-link/');
      expect(link).toMatchObject({ contact: { email: 'mark@contractor.test' }, accessCount: 0, allowEvidence: false, tokenHint: token.slice(-6) });
      const mail = outbox().at(-1)!;
      expect(mail.to).toBe('mark@contractor.test');
      expect(mail.text).toContain(token);

      await t.box.use({ scope: 'tenant', orgId: t.orgA });
      const row = await t.box.tx.actionLink.findUniqueOrThrow({ where: { id: link._id } });
      expect(row.tokenHash).not.toContain(token);
      expect(row.emailStatus).toBe('sent');

      await visit(token).expect(200);
      const listed = (await t.get(`/actions/${action._id}/external-links`).expect(200)).body.data;
      expect(listed[0]).toMatchObject({ accessCount: 1, emailStatus: 'sent' });
      expect(JSON.stringify(listed)).not.toContain(token);

      await visit('x'.repeat(43)).expect(404);
      await t.post(`/external-links/${link._id}/revoke`, {}, t.sessions.outsider).expect(404);
      await t.post(`/external-links/${link._id}/revoke`).expect(200);
      await t.post(`/external-links/${link._id}/revoke`).expect(409);
      await visit(token).expect(410);
      await publicPost(token, 'comments').send({ body: 'x' }).expect(410);

      const second = await send(action._id);
      await t.box.use({ scope: 'tenant', orgId: t.orgA });
      await t.box.tx.actionLink.update({ where: { id: second.link._id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await visit(second.token).expect(410);
    });

    it('rate limits the public page', async () => {
      const action = await create();
      const { token } = await send(action._id);
      const real = new RateLimiter();
      const spy = jest.spyOn(t.app.get(RateLimiter), 'hit').mockImplementation((key, limit) => real.hit(key, limit));
      try {
        for (let i = 0; i < 60; i += 1) await visit(token).expect(200);
        const refused = await visit(token).expect(429);
        expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
        for (let i = 0; i < 10; i += 1) await publicPost(token, 'comments').send({ body: `note ${i}` }).expect(200);
        await publicPost(token, 'comments').send({ body: 'one too many' }).expect(429);
      } finally {
        spy.mockRestore();
      }
    });

    it('shows one action only, takes comments and evidence, and can never close', async () => {
      const secret = await create({ title: 'SECRET OTHER ACTION' });
      const action = await create({ evidenceRequired: true, description: 'Closer is broken' });
      await t.post(`/actions/${action._id}/updates`, { body: 'INTERNAL NOTE' }).expect(201);
      const internal = (await attach(`/actions/${action._id}/evidence`, undefined, 'INTERNAL EVIDENCE').expect(201)).body.data;
      const reference = (await attach(`/actions/${action._id}/attachments`, undefined, 'Where it is').expect(201)).body.data;
      const foreign = (await attach(`/actions/${secret._id}/attachments`).expect(201)).body.data;
      await t.post(`/actions/${action._id}/external-links`, contact({ email: 'other@person.test', name: 'OTHER PERSON' })).expect(201);
      await t.idle();
      await t.box.use({ scope: 'tenant', orgId: t.orgA });
      await t.box.tx.evidence.update({ where: { id: internal._id }, data: { status: 'rejected' } });

      const { link, token } = await send(action._id);
      expect(link.allowEvidence).toBe(true);

      const page = await visit(token).expect(200);
      expect(page.headers['referrer-policy']).toBe('no-referrer');
      expect(page.headers['x-robots-tag']).toBe('noindex');
      const text = JSON.stringify(page.body.data);
      for (const hidden of ['SECRET', 'INTERNAL', 'OTHER PERSON', 'other@person.test', 'ownerId', 'ownerName', t.ids.manager]) {
        expect(text).not.toContain(hidden);
      }
      expect(page.body.data).toMatchObject({ status: 'open', contactName: 'Mark Ellis', awaitingReview: false });
      expect(page.body.data.attachments).toHaveLength(1);

      await visit(token, `/files/${reference.file._id}`).expect(200);
      await visit(token, `/files/${foreign.file._id}`).expect(404);
      await visit(token, `/files/${internal.file._id}`).expect(404);

      await request(t.server()).post(`/api/public/action-links/${token}/comments`).send({ body: 'x' }).expect(403);
      await publicPost(token, 'comments').send({ body: 'On my way' }).expect(200);
      await publicPost(token, 'complete').send({ note: 'Done' }).expect(409);
      await publicPost(token, 'evidence').field('description', 'Virus').attach('file', EICAR, 'a.pdf').expect(400);
      await publicPost(token, 'evidence').field('description', 'New closer').attach('file', PDF, 'closer.pdf').expect(200);
      const done = await publicPost(token, 'complete').send({ note: 'Replaced this morning' }).expect(200);
      expect(done.body.data).toMatchObject({ status: 'awaiting_verification', awaitingReview: true });
      expect(done.body.data.history.map((h: { kind: string }) => h.kind)).toEqual(['sent', 'comment', 'evidence', 'submitted']);
      await publicPost(token, 'complete').send({ note: 'Again' }).expect(409);
      await publicPost(token, 'evidence').field('description', 'More').attach('file', PDF, 'more.pdf').expect(409);
      await publicPost(token, 'verify').send({}).expect(404);

      const inside = await detail(action._id);
      expect(inside.action).toMatchObject({ status: 'awaiting_verification', completedByName: 'Mark Ellis (Contractor, Northfield)' });
      const external = (await auditOf(action._id)).filter((a) => a.actorRole === 'external');
      // Blocked virus, comment, upload, completion and one attachment download; page views are only counted.
      expect(external.map((a) => a.action).sort()).toEqual(['create', 'delete', 'download', 'update', 'update']);
      expect(external.every((a) => a.actorId === link._id)).toBe(true);

      const evidenceId = inside.evidence.find((e: { external?: boolean }) => e.external)._id;
      await t.post(`/actions/${action._id}/verify`, { decision: 'accept', summary: 'Good', acceptedEvidenceIds: [evidenceId] }).expect(200);
      const after = await visit(token).expect(200);
      expect(after.body.data.history.at(-1).kind).toBe('closed');
      await publicPost(token, 'comments').send({ body: 'x' }).expect(409);

      await t.post(`/properties/${propertyId}/archive`).expect(200);
      await visit(token).expect(410);
      await t.post(`/properties/${propertyId}/restore`).expect(200);
    });
  });
});
