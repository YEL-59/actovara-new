/**
 * Tenant isolation (task 2.3). Needs a real PostgreSQL with `prisma/roles.sql` and the migrations applied.
 * Everything runs as the application user inside transactions that are rolled back.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { runInContext } from '../src/database/db-context';
import { PrismaClient } from '../src/generated/prisma/client';

type Row = Record<string, unknown>;
interface Fixture {
  orgId: string;
  rows: Record<string, Row>;
}

const now = new Date().toISOString();
const PERMISSION = '42501'; // refused by a grant or a Row-Level Security check
const FOREIGN_KEY = '23503'; // refused by an integrity trigger that cannot see the other organisation

/** Tables an organisation owns, in insert order. */
const TENANT_TABLES = [
  'organisations', 'users', 'sessions', 'invite_tokens', 'password_reset_tokens', 'org_counters', 'stored_files',
  'properties', 'compliance_types', 'legislation_refs', 'property_requirements', 'certificates', 'actions',
  'action_updates', 'action_attachments', 'evidence', 'action_links', 'reports', 'share_links', 'share_accesses',
  'notification_logs', 'import_drafts', 'import_logs', 'audit_logs',
];
const NO_UPDATE = ['legislation_refs', 'action_updates', 'reports', 'share_accesses', 'import_logs', 'audit_logs'];
const TRIGGER_GUARDED = ['sessions', 'invite_tokens', 'password_reset_tokens', 'legislation_refs'];
/** Customer data the platform administrator must never see (docs/14, section 3). */
const HIDDEN_FROM_PLATFORM = [
  'org_counters', 'stored_files', 'properties', 'property_requirements', 'certificates', 'actions', 'action_updates',
  'action_attachments', 'evidence', 'action_links', 'reports', 'share_links', 'share_accesses', 'import_drafts', 'import_logs',
];

const globalTypeId = randomUUID();

function fixture(label: string): Fixture {
  const orgId = randomUUID();
  const id = () => randomUUID();
  const [user, file, property, type, requirement, certificate, action, share] = Array.from({ length: 8 }, id);
  const token = () => ({ id: id(), user_id: user, org_id: orgId, token_hash: id(), expires_at: now });
  const person = { uploaded_by_id: user, uploaded_by_name: label };
  const creator = { created_by_id: user, created_by_name: label };
  const rows: Record<string, Row> = {
    organisations: { id: orgId, name: label, email: `${label}@x.test`, address_line1: '1', city: 'L', postcode: 'SW1A 1AA', due_soon_days: 60, seat_limit: 5, updated_at: now },
    users: { id: user, org_id: orgId, name: label, email: `${id()}@x.test`, role: 'org_admin', notification_prefs: '{}', updated_at: now },
    sessions: { ...token(), csrf_secret: 'c', ip: 'i', user_agent: 'u', last_seen_at: now },
    invite_tokens: token(),
    password_reset_tokens: token(),
    org_counters: { org_id: orgId, name: 'action', value: 1 },
    stored_files: { id: file, org_id: orgId, storage_key: id(), name: 'f.pdf', mime_type: 'application/pdf', size_bytes: 1, checksum: 'c' },
    properties: { id: property, org_id: orgId, reference: 'P-1', name: label, address_line1: '1', city: 'L', postcode: 'SW1A 1AA', type: 'hmo', updated_at: now },
    compliance_types: { id: type, org_id: orgId, name: 'Own', code: 'OWN', category: 'x', applicable_to: ['hmo'], sort_order: 2, updated_at: now },
    legislation_refs: { id: id(), complianceType: undefined, compliance_type_id: type, org_id: orgId, version: 1, text: 't', effective_from: now, edited_by: label },
    property_requirements: { id: requirement, org_id: orgId, property_id: property, compliance_type_id: globalTypeId, updated_at: now },
    certificates: { id: certificate, org_id: orgId, property_id: property, requirement_id: requirement, compliance_type_id: globalTypeId, version: 1, issue_date: now, ...person },
    actions: { id: action, org_id: orgId, reference: 'ACT-1', property_id: property, title: 't', source: 'manual', priority: 'low', owner_id: user, due_date: now, updated_at: now },
    action_updates: { id: id(), org_id: orgId, action_id: action, author_user_id: user, author_name: label, type: 'note' },
    action_attachments: { id: id(), org_id: orgId, action_id: action, file_id: file, ...person },
    evidence: { id: id(), org_id: orgId, action_id: action, file_id: file, description: 'd', uploaded_by_name: label },
    action_links: { id: id(), org_id: orgId, action_id: action, contact_name: 'c', contact_email: 'c@x.test', contact_role: 'other', token_hash: id(), token_hint: 'h', expires_at: now, ...creator },
    reports: { id: id(), org_id: orgId, property_id: property, reference: 'R-1', generated_by_id: user, generated_by_name: label, generated_at: now, file_id: file, snapshot: '{}', snapshot_data: '{}', disclaimer_version: 'v1' },
    share_links: { id: share, org_id: orgId, property_id: property, token_hash: id(), token_hint: 'h', expires_at: now, ...creator },
    share_accesses: { id: id(), org_id: orgId, share_link_id: share, accessed_at: now, ip: 'i', user_agent: 'u', outcome: 'granted' },
    notification_logs: { id: id(), org_id: orgId, recipient_email: 'n@x.test', type: 'cert_expiry', subject: 's' },
    import_drafts: { id: id(), org_id: orgId, import_type: 'properties', file_name: 'f.csv', date_format: 'yyyy-mm-dd', csv_text: 'a', mapping: '{}', created_by_id: user, expires_at: now },
    import_logs: { id: id(), org_id: orgId, import_type: 'properties', file_name: 'f.csv', date_format: 'yyyy-mm-dd', total_rows: 1, imported_count: 1, skipped_count: 0, error_count: 0, status: 'completed', created_by_id: user, created_by_name: label },
    audit_logs: { id: id(), org_id: orgId, actor_name: label, actor_role: 'org_admin', action: 'create', entity_type: 'property', summary: 's', ip: 'i', request_id: 'r' },
  };
  delete rows.legislation_refs.complianceType;
  return { orgId, rows };
}

const key = (table: string) => (table === 'organisations' ? 'id' : 'org_id');

describe('Row-Level Security', () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  const a = fixture('A');
  const b = fixture('B');

  const context = (scope: string, orgId = '') =>
    db.query(`SELECT set_config('app.scope', $1, true), set_config('app.current_org_id', $2, true)`, [scope, orgId]);
  const asTenant = (f: Fixture) => context('tenant', f.orgId);
  const asPlatform = () => context('platform');
  const asNobody = () => context('');

  const insert = (table: string, row: Row) => {
    const cols = Object.keys(row);
    return db.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(row));
  };

  /** Runs a statement that is expected to be harmless or refused, then undoes it. */
  async function attempt(run: () => Promise<{ rowCount: number | null }>): Promise<{ rows: number; code?: string }> {
    await db.query('SAVEPOINT s');
    try {
      const result = await run();
      return { rows: result.rowCount ?? 0 };
    } catch (error) {
      return { rows: 0, code: (error as { code?: string }).code };
    } finally {
      await db.query('ROLLBACK TO SAVEPOINT s');
    }
  }

  const count = async (table: string, where = 'true', values: unknown[] = []) =>
    Number((await db.query(`SELECT count(*) FROM ${table} WHERE ${where}`, values)).rows[0].count);

  beforeAll(async () => {
    await db.connect();
    await db.query('BEGIN');
    await asPlatform();
    await insert('compliance_types', { id: globalTypeId, name: 'Global', code: `G-${globalTypeId.slice(0, 8)}`, category: 'x', applicable_to: ['hmo'], sort_order: 1, updated_at: now });
    for (const f of [a, b]) {
      await asPlatform();
      await insert('organisations', f.rows.organisations);
      await asTenant(f);
      for (const table of TENANT_TABLES.slice(1)) await insert(table, f.rows[table]);
    }
  });

  afterAll(async () => {
    await db.query('ROLLBACK').catch(() => undefined);
    await db.end();
  });

  describe('setup', () => {
    it('connects as a user that cannot bypass RLS and owns nothing', async () => {
      const role = (await db.query('SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = current_user')).rows[0];
      expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
      expect(await count('pg_tables', "schemaname = 'public' AND tableowner = current_user")).toBe(0);
      expect(await count('pg_auth_members m JOIN pg_roles r ON r.oid = m.member', 'r.rolname = current_user')).toBe(0);
    });

    it('forces RLS on every table', async () => {
      const open = await db.query(
        `SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','p')
         AND relname <> '_prisma_migrations' AND NOT (relrowsecurity AND relforcerowsecurity)`,
      );
      expect(open.rows).toEqual([]);
    });

    it('covers every table in this test', async () => {
      const all = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`);
      expect(all.rows.map((r) => r.tablename).sort()).toEqual([...TENANT_TABLES, 'login_throttles'].sort());
    });

    it.each(['login_throttles', '_prisma_migrations'])('gives the application no access to %s', async (table) => {
      expect((await attempt(() => db.query(`SELECT * FROM ${table}`))).code).toBe(PERMISSION);
    });

    it('cannot change the schema or switch RLS off', async () => {
      await asTenant(a);
      for (const sql of ['CREATE TABLE x (id int)', 'ALTER TABLE properties DISABLE ROW LEVEL SECURITY', 'TRUNCATE properties', 'SET ROLE actovara_owner']) {
        expect((await attempt(() => db.query(sql))).code).toBe(PERMISSION);
      }
    });
  });

  describe.each(TENANT_TABLES)('%s: organisation A against organisation B', (table) => {
    it('sees its own row and none of the other', async () => {
      await asTenant(a);
      expect(await count(table, `${key(table)} = $1`, [a.orgId])).toBe(1);
      expect(await count(table, `${key(table)} = $1`, [b.orgId])).toBe(0);
    });

    it('cannot insert a row for the other', async () => {
      await asTenant(a);
      const fresh: Row = { ...b.rows[table] };
      if ('id' in fresh) fresh.id = randomUUID();
      const result = await attempt(() => insert(table, fresh));
      expect(TRIGGER_GUARDED.includes(table) ? [PERMISSION, FOREIGN_KEY] : [PERMISSION]).toContain(result.code);
    });

    it('cannot update the other', async () => {
      await asTenant(a);
      const column = key(table);
      const result = await attempt(() => db.query(`UPDATE ${table} SET ${column} = ${column} WHERE ${column} = $1`, [b.orgId]));
      expect(result.rows).toBe(0);
      expect(result.code).toBe(NO_UPDATE.includes(table) ? PERMISSION : undefined);
    });

    it('cannot hand its own row to the other', async () => {
      await asTenant(a);
      const column = key(table);
      const target = table === 'organisations' ? randomUUID() : b.orgId;
      const result = await attempt(() => db.query(`UPDATE ${table} SET ${column} = $1 WHERE ${column} = $2`, [target, a.orgId]));
      expect([PERMISSION, FOREIGN_KEY]).toContain(result.code);
    });

    it('cannot delete the other', async () => {
      await asTenant(a);
      const result = await attempt(() => db.query(`DELETE FROM ${table} WHERE ${key(table)} = $1`, [b.orgId]));
      expect(result.rows).toBe(0);
      expect(result.code).toBe(table === 'import_drafts' ? undefined : PERMISSION);
      await asTenant(b);
      expect(await count(table, `${key(table)} = $1`, [b.orgId])).toBe(1);
    });

    it('shows nothing and accepts nothing without a context', async () => {
      for (const [scope, orgId] of [['', ''], ['tenant', ''], ['', a.orgId], ['nonsense', a.orgId]]) {
        await context(scope, orgId);
        expect(await count(table)).toBe(0);
      }
      await asNobody();
      const fresh: Row = { ...a.rows[table] };
      if ('id' in fresh) fresh.id = randomUUID();
      expect((await attempt(() => insert(table, fresh))).code).toBeDefined();
    });
  });

  describe('shared and platform rules', () => {
    it('lets every organisation read global document types but not change them', async () => {
      await asTenant(a);
      expect(await count('compliance_types', 'id = $1', [globalTypeId])).toBe(1);
      expect((await attempt(() => db.query('UPDATE compliance_types SET name = $1 WHERE id = $2', ['x', globalTypeId]))).rows).toBe(0);
    });

    it.each(HIDDEN_FROM_PLATFORM)('shows the platform administrator nothing from %s', async (table) => {
      await asPlatform();
      expect(await count(table)).toBe(0);
    });

    it('limits the platform administrator to global types and the support audit view', async () => {
      await asPlatform();
      expect(await count('compliance_types', 'org_id IS NOT NULL')).toBe(0);
      expect(await count('audit_logs', 'org_id = ANY($1)', [[a.orgId, b.orgId]])).toBe(0);
      await asTenant(a);
      await insert('audit_logs', { ...a.rows.audit_logs, id: randomUUID(), entity_type: 'user' });
      await asPlatform();
      expect(await count('audit_logs', 'org_id = $1', [a.orgId])).toBe(1);
    });
  });
});

describe('runInContext', () => {
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  afterAll(() => client.$disconnect());

  it('sets the context for one transaction only', async () => {
    const orgId = randomUUID();
    const read = `SELECT current_setting('app.current_org_id', true) AS org, current_setting('app.scope', true) AS scope`;
    const inside = await runInContext(client, { scope: 'tenant', orgId }, (tx) => tx.$queryRawUnsafe<Row[]>(read));
    expect(inside[0]).toEqual({ org: orgId, scope: 'tenant' });
    const after = await client.$queryRawUnsafe<Row[]>(read);
    expect(after[0].org || '').toBe('');
    expect(after[0].scope || '').toBe('');
  });

  it('makes a row visible only inside the right context, and rolls back on error', async () => {
    const id = randomUUID();
    const seen: number[] = [];
    await expect(
      runInContext(client, { scope: 'platform' }, async (tx) => {
        await tx.organisation.create({ data: { id, name: 'T', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 5 } });
        seen.push(await tx.organisation.count({ where: { id } }));
        throw new Error('undo');
      }),
    ).rejects.toThrow('undo');
    seen.push(await runInContext(client, { scope: 'platform' }, (tx) => tx.organisation.count({ where: { id } })));
    expect(seen).toEqual([1, 0]);
  });

  it('refuses a tenant context without a valid organisation id', async () => {
    await expect(runInContext(client, { scope: 'tenant', orgId: "x'; --" }, async () => 1)).rejects.toThrow(/organisation id/);
  });
});
