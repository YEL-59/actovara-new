/** CSV import of properties and certificates, and the import history (tasks 7.1 to 7.3). */
import 'dotenv/config';
process.env.LOG_LEVEL = 'silent';

import { addMonths } from '../src/modules/certificates/expiry';
import { Session, startApp } from './support/app';

describe('CSV import (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;

  beforeAll(async () => {
    t = await startApp();
    await t.box.use({ scope: 'platform' });
    await t.box.tx.complianceType.updateMany({ where: { orgId: null }, data: { active: false } });
    await t.post('/compliance-types', { name: 'Gas Check', code: `GAS_${t.run}`, applicableTo: ['residential', 'commercial'], storeOnly: false, defaultRenewalMonths: 12 }).expect(201);
    await t.post('/compliance-types', { name: 'Open Ended', code: `OPEN_${t.run}`, applicableTo: ['residential'], storeOnly: false, defaultRenewalMonths: null }).expect(201);
  });
  afterAll(async () => {
    await t?.close();
  });

  const HEADER = 'Reference,Property Name,Address Line 1,City,Postcode,Property Type,Units,Floors';
  const preview = (type: string, csvText: string, extra: object = {}, s?: Session) =>
    t.post(`/imports/${type}/preview`, { fileName: `${type}.csv`, csvText, dateFormat: 'dd/mm/yyyy', ...extra }, s);
  const commit = (type: string, importId: string, extra: object = {}, s?: Session) => t.post(`/imports/${type}/commit`, { importId, ...extra }, s);
  const properties = async () => (await t.get('/properties?limit=500&status=all').expect(200)).body.data;

  it('previews without importing, commits the good rows and reports the bad and duplicate ones', async () => {
    await t.property({ reference: 'EXIST-1' });
    const before = (await properties()).length;
    const csv = [
      HEADER,
      'CSV-1,"Cedar Mews, North","18 Cedar Way",Manchester,m4 5aa,Residential,6,3',
      'exist-1,Already there,1 High Street,Leeds,LS1 1AA,hmo,,',
      'CSV-2,Bad postcode,9 High Street,Leeds,NOPE,commercial,2,1',
      'CSV-3,,9 High Street,Leeds,LS1 1AA,castle,0,x',
      'CSV-1,Repeated,18 Cedar Way,Manchester,M4 5AA,residential,,',
      'CSV-4,Harbour View,42 Dock Road,Bristol,BS1 5AB,commercial,,',
    ].join('\r\n');
    const seen = (await preview('properties', `\uFEFF${csv}`, {}, t.sessions.manager).expect(200)).body.data;
    expect(seen).toMatchObject({ totalRows: 6, validCount: 2, duplicateCount: 2, errorCount: 2 });
    expect(seen.rows.map((r: { status: string }) => r.status)).toEqual(['valid', 'duplicate', 'error', 'error', 'duplicate', 'valid']);
    expect(seen.rows[0].mapped.name).toBe('Cedar Mews, North');
    expect((await properties()).length).toBe(before);

    await commit('properties', seen.importId, {}, t.sessions.outsider).expect(404);
    // The path is not trusted: the stored draft says these are properties.
    const done = (await commit('certificates', seen.importId, { skipDuplicates: false }).expect(201)).body.data;
    expect(done).toMatchObject({ importedCount: 2, skippedCount: 2, errorCount: 2 });
    expect(done.log).toMatchObject({ importType: 'properties', status: 'partial', createdBy: { name: 'admin' } });
    expect(done.log.errors.map((e: { row: number }) => e.row)).toEqual(expect.arrayContaining([3, 4]));
    const after = await properties();
    expect(after.length).toBe(before + 2);
    const cedar = after.find((p: { reference: string }) => p.reference === 'CSV-1');
    expect(cedar).toMatchObject({ name: 'Cedar Mews, North', units: 6, address: { postcode: 'M4 5AA' }, ragStatus: 'red' });
    expect((await t.get(`/properties/${cedar._id}/requirements`).expect(200)).body.data).toHaveLength(2);

    await commit('properties', seen.importId).expect(409);
    await commit('properties', t.ids.admin).expect(404);
  });

  it('refuses empty, oversize and fully invalid files, and handles a large one', async () => {
    await preview('properties', HEADER).expect(400);
    await preview('properties', 'x'.repeat(2 * 1024 * 1024 + 1)).expect(400);
    await preview('properties', 'x'.repeat(6 * 1024 * 1024)).expect(413);
    await preview('nonsense', `${HEADER}\na,b,c,d,e,f,,`).expect(404);
    await preview('properties', `${HEADER}\na,b,c,d,e,f,,`, { dateFormat: 'mm/dd/yyyy' }).expect(400);
    const rows = (n: number) => Array.from({ length: n }, (_, i) => `BIG-${i},Block ${i},${i} Long Road,Leeds,LS1 1AA,commercial,,`);
    await preview('properties', [HEADER, ...rows(5001)].join('\n')).expect(400);

    const bad = (await preview('properties', `${HEADER}\n,,,,,,,`.replace(',,,,,,,', 'Z,,,,,,,')).expect(200)).body.data;
    await commit('properties', bad.importId).expect(400);

    const big = (await preview('properties', [HEADER, ...rows(400)].join('\n')).expect(200)).body.data;
    expect(big.validCount).toBe(400);
    expect((await commit('properties', big.importId).expect(201)).body.data).toMatchObject({ importedCount: 400, skippedCount: 0 });
  }, 120_000);

  it('imports certificates, never silently, and lists each import once', async () => {
    const home = await t.property({ reference: 'HOME-1' });
    const header = 'Property Ref,Compliance Code,Issue Date,Expiry Date,Notes';
    const gas = `GAS_${t.run}`;
    const csv = [
      header,
      `HOME-1,${gas},01/03/2026,,calculated`,
      `HOME-1,gas check,01/03/2025,01/03/2026,older one`,
      `NOPE-9,${gas},01/03/2026,,unknown property`,
      `HOME-1,${gas},2026-03-01,,wrong format`,
      `HOME-1,${gas},31/02/2026,,no such day`,
      `HOME-1,OPEN_${t.run},01/03/2026,,needs expiry`,
      `HOME-1,${gas},01/03/2026,,repeated`,
    ].join('\n');
    const seen = (await preview('certificates', csv).expect(200)).body.data;
    expect(seen).toMatchObject({ totalRows: 7, validCount: 2, duplicateCount: 1, errorCount: 4 });
    expect((await t.get(`/certificates?propertyId=${home._id}&current=false`).expect(200)).body.data).toEqual([]);
    expect((await commit('certificates', seen.importId).expect(201)).body.data).toMatchObject({ importedCount: 2, skippedCount: 1, errorCount: 4 });

    const all = (await t.get(`/certificates?propertyId=${home._id}&current=false`).expect(200)).body.data;
    expect(all).toHaveLength(2);
    const current = all.find((c: { isCurrent: boolean }) => c.isCurrent);
    expect(current).toMatchObject({ issueDate: '2026-03-01', expiryDate: addMonths('2026-03-01', 12), expiryCalculated: true });
    expect(current.file).toBeUndefined();
    await t.get(`/certificates/${current._id}/file`).expect(404);

    // A duplicate accepted on purpose becomes a new version; an older row never replaces the current one.
    const again = (await preview('certificates', [header, `HOME-1,${gas},01/03/2026,,again`, `HOME-1,${gas},01/03/2024,,ancient`].join('\n')).expect(200)).body.data;
    await commit('certificates', again.importId, { skipDuplicates: false }).expect(201);
    const history = (await t.get(`/certificates/${current._id}/history`).expect(200)).body.data;
    expect(history).toHaveLength(4);
    const newest = history.filter((c: { isCurrent: boolean }) => c.isCurrent);
    expect(newest).toHaveLength(1);
    expect(newest[0]).toMatchObject({ issueDate: '2026-03-01', notes: 'again' });

    const list = (await t.get('/imports?importType=certificates').expect(200)).body;
    expect(list.meta.total).toBe(2);
    expect(list.data[0]).toMatchObject({ importedCount: 2, createdBy: { name: 'admin' }, status: 'completed' });
    expect((await t.get('/imports', t.sessions.outsider).expect(200)).body.data).toEqual([]);
    await t.get('/imports', t.sessions.platform).expect(403);

    await t.box.use({ scope: 'tenant', orgId: t.orgA });
    expect(await t.box.tx.auditLog.count({ where: { action: 'import', entityType: 'certificate' } })).toBe(2);
  });
});
