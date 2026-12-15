/** Requirement applicability and overrides (4.6); certificate upload, expiry, versions, download and audit (4.7). */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import request from 'supertest';
import { addMonths } from '../src/modules/certificates/expiry';
import { todayInTimezone } from '../src/modules/status/status.engine';
import { PDF, PNG, Session, startApp } from './support/app';

const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(12)]);
const EXE = Buffer.from('MZ\u0090\u0000not a pdf');

describe('requirements and certificates (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  const today = todayInTimezone();
  const ago = (days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
  let gas: string;
  let openEnded: string;

  beforeAll(async () => {
    t = await startApp();
    const type = async (code: string, defaultRenewalMonths: number | null) =>
      (
        await t
          .post('/compliance-types', { name: code, code: `${code}_${t.run}`, applicableTo: ['commercial'], storeOnly: false, defaultRenewalMonths })
          .expect(201)
      ).body.data._id as string;
    gas = await type('GASX', 12);
    openEnded = await type('OPENX', null);
  });
  afterAll(async () => {
    await t?.close();
  });

  const requirements = async (propertyId: string, s?: Session) => (await t.get(`/properties/${propertyId}/requirements`, s).expect(200)).body.data;
  const requirementFor = async (propertyId: string, typeId: string) =>
    (await requirements(propertyId)).find((r: { complianceTypeId: string }) => r.complianceTypeId === typeId);

  const upload = (fields: Record<string, string>, bytes: Buffer = PDF, name = 'cert.pdf', s?: Session) => {
    let call = t.multipart('/certificates', s);
    for (const [key, value] of Object.entries(fields)) call = call.field(key, value);
    return call.attach('file', bytes, name);
  };

  it('requires a reason for not applicable, and keeps archived properties read-only', async () => {
    const property = await t.property({ type: 'commercial' });
    const req = await requirementFor(property._id, gas);
    expect(req).toMatchObject({ applicability: 'applicable', status: 'missing' });
    expect(req.complianceType.name).toBe('GASX');

    const refused = await t.patch(`/requirements/${req._id}`, { applicability: 'not_applicable', naReason: '   ' }).expect(400);
    expect(refused.body.errorSources[0].path).toBe('naReason');
    await t.patch(`/requirements/${req._id}`, { applicability: 'applicable', renewalMonthsOverride: 241 }).expect(400);
    await t.patch(`/requirements/${req._id}`, { applicability: 'applicable', renewalMonthsOverride: 0 }).expect(400);

    const na = await t.patch(`/requirements/${req._id}`, { applicability: 'not_applicable', naReason: 'No gas supply' }, t.sessions.manager).expect(200);
    expect(na.body.data).toMatchObject({ applicability: 'not_applicable', naReason: 'No gas supply', status: 'not_applicable' });
    await upload({ requirementId: req._id, issueDate: ago(1) }).expect(409);
    const back = await t.patch(`/requirements/${req._id}`, { applicability: 'applicable' }).expect(200);
    expect(back.body.data).toMatchObject({ status: 'missing' });
    expect(back.body.data.naReason).toBeUndefined();

    await t.patch(`/requirements/${req._id}`, { applicability: 'applicable' }, t.sessions.outsider).expect(404);
    await t.get(`/properties/${property._id}/requirements`, t.sessions.outsider).expect(404);
    await t.get(`/properties/${property._id}/requirements`, t.sessions.platform).expect(403);

    await t.post(`/properties/${property._id}/archive`).expect(200);
    await t.patch(`/requirements/${req._id}`, { applicability: 'applicable' }).expect(409);
    await upload({ requirementId: req._id, issueDate: ago(1) }).expect(409);
  });

  it('calculates expiry from the cycle and the override, and keeps every version downloadable', async () => {
    const property = await t.property({ type: 'commercial' });
    const req = await requirementFor(property._id, gas);

    const first = await upload({ requirementId: req._id, issueDate: ago(400), expiryDate: '', notes: 'Old one' }).expect(201);
    expect(first.body.data).toMatchObject({ version: 1, isCurrent: true, expiryCalculated: true, expiryDate: addMonths(ago(400), 12) });
    expect(first.body.data.file).toMatchObject({ name: 'cert.pdf', mimeType: 'application/pdf', scanStatus: 'clean' });
    expect((await requirementFor(property._id, gas)).status).toBe('overdue');

    const overridden = await t.patch(`/requirements/${req._id}`, { applicability: 'applicable', renewalMonthsOverride: 24 }).expect(200);
    expect(overridden.body.data.renewalMonthsOverride).toBe(24);

    const second = await upload({ requirementId: req._id, issueDate: ago(10) }, PNG, 'new.png', t.sessions.manager).expect(201);
    expect(second.body.message).toContain('Version 2');
    expect(second.body.data).toMatchObject({ version: 2, expiryCalculated: true, expiryDate: addMonths(ago(10), 24) });

    const now = await requirementFor(property._id, gas);
    expect(now).toMatchObject({ status: 'valid', currentCertificateId: second.body.data._id, nextDueDate: addMonths(ago(10), 24) });

    const history = (await t.get(`/certificates/${first.body.data._id}/history`).expect(200)).body.data;
    expect(history.map((c: { version: number; isCurrent: boolean }) => [c.version, c.isCurrent])).toEqual([[2, true], [1, false]]);
    expect(history[1].supersededAt).toBeDefined();
    expect(history[1].requirementStatus).toBeUndefined();

    for (const [id, bytes] of [[first.body.data._id, PDF], [second.body.data._id, PNG]] as const) {
      const link = (await t.get(`/certificates/${id}/file`).expect(200)).body.data;
      const download = await request(t.server())
        .get(new URL(link.url).pathname)
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(download.body).toEqual(bytes);
    }

    await t.box.use({ scope: 'tenant', orgId: t.orgA });
    const ids = [first.body.data._id, second.body.data._id];
    const audit = await t.box.tx.auditLog.findMany({ where: { entityType: 'certificate', entityId: { in: ids } } });
    expect(audit.filter((a) => a.action === 'create')).toHaveLength(2);
    expect(audit.filter((a) => a.action === 'download')).toHaveLength(2);

    const list = (await t.get(`/certificates?propertyId=${property._id}`).expect(200)).body;
    expect(list.data).toHaveLength(1);
    expect(list.meta.total).toBe(1);
    expect(list.data[0]).toMatchObject({ requirementStatus: 'valid', complianceTypeName: 'GASX' });
    expect((await t.get(`/certificates?propertyId=${property._id}&current=false`).expect(200)).body.data).toHaveLength(2);
    expect((await t.get(`/certificates?propertyId=${property._id}&status=overdue`).expect(200)).body.data).toHaveLength(0);
    expect((await t.get(`/certificates/summary?propertyId=${property._id}`).expect(200)).body.data).toEqual({
      current: 1, overdue: 0, dueSoon: 0, valid: 1, stored: 0, calculated: 1,
    });

    await t.get(`/certificates/${first.body.data._id}/file`, t.sessions.outsider).expect(404);
    await t.get(`/certificates/${first.body.data._id}/history`, t.sessions.outsider).expect(404);
    expect((await t.get('/certificates', t.sessions.outsider).expect(200)).body.data).toEqual([]);
    await upload({ requirementId: req._id, issueDate: ago(1) }, PDF, 'x.pdf', t.sessions.outsider).expect(404);
  });

  it('validates dates and files', async () => {
    const property = await t.property({ type: 'commercial' });
    const req = await requirementFor(property._id, openEnded);
    const path = async (fields: Record<string, string>) =>
      (await upload({ requirementId: req._id, ...fields }).expect(400)).body.errorSources[0].path;

    expect(await path({ issueDate: ago(5) })).toBe('expiryDate');
    expect(await path({ issueDate: ago(-1), expiryDate: ago(-30) })).toBe('issueDate');
    expect(await path({ issueDate: ago(5), expiryDate: ago(5) })).toBe('expiryDate');
    expect(await path({ issueDate: '2026-02-30', expiryDate: '2030-01-01' })).toBe('issueDate');
    expect(await path({ issueDate: 'yesterday', expiryDate: '2030-01-01' })).toBe('issueDate');
    await upload({ requirementId: req._id, issueDate: ago(5), expiryDate: ago(-30) }, EXE, 'virus.pdf').expect(400);
    await upload({ requirementId: req._id, issueDate: ago(5), expiryDate: ago(-30) }, Buffer.concat([PDF, Buffer.alloc(20 * 1024 * 1024)])).expect(413);
    await t.multipart('/certificates').field('requirementId', req._id).field('issueDate', ago(5)).field('expiryDate', ago(-30)).expect(400);

    const ok = await upload({ requirementId: req._id, issueDate: ago(5), expiryDate: ago(-30), reviewDate: ago(-10) }, HEIC, 'photo.heic').expect(201);
    expect(ok.body.data).toMatchObject({ version: 1, expiryCalculated: false, expiryDate: ago(-30), reviewDate: ago(-10) });
    expect(ok.body.data.file.mimeType).toBe('image/heic');
    expect((await requirementFor(property._id, openEnded)).status).toBe('due_soon');
  });
});
