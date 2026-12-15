/** Document types: global and organisation types, attachment, legislation versions, isolation (task 4.5). */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { startApp } from './support/app';

describe('document types (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  const code = (prefix: string) => `${prefix}_${t.run}`.toUpperCase();

  beforeAll(async () => {
    t = await startApp();
  });
  afterAll(async () => {
    await t?.close();
  });

  const body = (prefix: string, overrides: object = {}) => ({
    name: `Type ${prefix}`,
    code: code(prefix).toLowerCase(),
    category: 'Other',
    applicableTo: ['commercial'],
    storeOnly: false,
    defaultRenewalMonths: 12,
    ...overrides,
  });

  const requirementTypes = async (orgId: string, propertyId: string) => {
    await t.box.use({ scope: 'tenant', orgId });
    const rows = await t.box.tx.propertyRequirement.findMany({ where: { propertyId }, select: { complianceTypeId: true } });
    return rows.map((r) => r.complianceTypeId);
  };

  it('attaches an organisation type on create, widen and reactivation, and never removes requirements', async () => {
    const shop = await t.property({ type: 'commercial' });
    const house = await t.property({ type: 'residential' });

    const res = await t.post('/compliance-types', body('ORG1', { legislation: 'First text' })).expect(201);
    const type = res.body.data;
    expect(res.body.message).toBe('Document type added and added to 1 property');
    expect(type).toMatchObject({ orgId: t.orgA, code: code('ORG1'), defaultRenewalMonths: 12, affectsRag: true, active: true });
    expect(type.legislationRefs).toEqual([expect.objectContaining({ version: 1, text: 'First text', editedBy: 'admin' })]);
    expect(await requirementTypes(t.orgA, shop._id)).toContain(type._id);
    expect(await requirementTypes(t.orgA, house._id)).not.toContain(type._id);

    const widened = await t.patch(`/compliance-types/${type._id}`, { applicableTo: ['commercial', 'residential'], legislation: 'Second text' }).expect(200);
    expect(widened.body.data.legislationRefs.map((l: { version: number }) => l.version)).toEqual([1, 2]);
    expect(await requirementTypes(t.orgA, house._id)).toContain(type._id);

    const narrowed = await t.patch(`/compliance-types/${type._id}`, { applicableTo: ['commercial'], active: false, legislation: 'Second text' }).expect(200);
    expect(narrowed.body.data.legislationRefs).toHaveLength(2);
    expect(await requirementTypes(t.orgA, house._id)).toContain(type._id);

    const later = await t.property({ type: 'commercial' });
    expect(await requirementTypes(t.orgA, later._id)).not.toContain(type._id);
    await t.patch(`/compliance-types/${type._id}`, { active: true }).expect(200);
    expect(await requirementTypes(t.orgA, later._id)).toContain(type._id);

    const stored = await t.patch(`/compliance-types/${type._id}`, { storeOnly: true, affectsRag: false }).expect(200);
    expect(stored.body.data).toMatchObject({ storeOnly: true, defaultRenewalMonths: null, affectsRag: false });

    await t.box.use({ scope: 'tenant', orgId: t.orgA });
    const audit = await t.box.tx.auditLog.findMany({ where: { entityType: 'compliance_type', entityId: type._id } });
    expect(audit.filter((a) => a.action === 'create')).toHaveLength(1);
    expect(audit.filter((a) => a.action === 'update')).toHaveLength(4);
    expect(audit.every((a) => a.action === 'create' || (a.before && a.after))).toBe(true);
  });

  it('keeps organisation types private and lets only the platform manage global ones', async () => {
    const theirs = (await t.post('/compliance-types', body('ORGB'), t.sessions.outsider).expect(201)).body.data;
    const listA = (await t.get('/compliance-types').expect(200)).body.data.map((x: { _id: string }) => x._id);
    expect(listA).not.toContain(theirs._id);
    await t.patch(`/compliance-types/${theirs._id}`, { name: 'Stolen' }).expect(404);
    await t.patch(`/compliance-types/${theirs._id}`, { name: 'Stolen' }, t.sessions.platform).expect(404);

    await t.post('/compliance-types', body('NOPE'), t.sessions.manager).expect(403);
    await t.get('/compliance-types', t.sessions.manager).expect(200);

    const shopA = await t.property({ type: 'mixed' });
    const shopB = await t.property({ type: 'mixed' }, t.sessions.outsider);
    const global = (await t.post('/compliance-types', body('GLOB', { applicableTo: ['mixed'] }), t.sessions.platform).expect(201)).body.data;
    await t.idle();
    expect(global.orgId).toBeNull();
    expect(await requirementTypes(t.orgA, shopA._id)).toContain(global._id);
    expect(await requirementTypes(t.orgB, shopB._id)).toContain(global._id);

    await t.patch(`/compliance-types/${global._id}`, { name: 'Mine now' }).expect(403);
    const platformList = (await t.get('/compliance-types', t.sessions.platform).expect(200)).body.data;
    expect(platformList.every((x: { orgId: string | null }) => x.orgId === null)).toBe(true);

    const shopLater = await t.property({ type: 'hmo' });
    await t.patch(`/compliance-types/${global._id}`, { applicableTo: ['mixed', 'hmo'], legislation: 'Law v1' }, t.sessions.platform).expect(200);
    await t.idle();
    expect(await requirementTypes(t.orgA, shopLater._id)).toContain(global._id);
  });

  it('rejects used codes and invalid input', async () => {
    await t.post('/compliance-types', body('DUP')).expect(201);
    const dup = await t.post('/compliance-types', body('DUP')).expect(400);
    expect(dup.body.errorSources[0].path).toBe('code');
    await t.post('/compliance-types', body('SHARED'), t.sessions.platform).expect(201);
    await t.idle();
    await t.post('/compliance-types', body('SHARED')).expect(400);

    await t.post('/compliance-types', body('BAD1', { applicableTo: [] })).expect(400);
    await t.post('/compliance-types', body('BAD2', { applicableTo: ['castle'] })).expect(400);
    await t.post('/compliance-types', body('BAD3', { defaultRenewalMonths: 121 })).expect(400);
    await t.post('/compliance-types', body('BAD4', { orgId: t.orgB })).expect(400);
    const open = (await t.post('/compliance-types', body('OPEN', { defaultRenewalMonths: null })).expect(201)).body.data;
    expect(open.defaultRenewalMonths).toBeNull();
    await t.patch(`/compliance-types/${open._id}`, { code: 'NEW' }).expect(400);
    await t.get('/compliance-types?active=maybe').expect(400);
  });
});
