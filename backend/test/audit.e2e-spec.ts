/** Append-only audit log (task 2.4). Needs a real PostgreSQL; every test rolls back. */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { DbContext, runInContext } from '../src/database/db-context';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { AuditEntry, AuditService } from '../src/modules/audit/audit.service';

const PERMISSION = '42501';
const APPEND_ONLY = '23001';
const APPEND_ONLY_TABLES = ['audit_logs', 'action_updates', 'reports', 'share_accesses', 'legislation_refs'];
const statements = (table: string) => [
  `UPDATE ${table} SET org_id = org_id`,
  `DELETE FROM ${table}`,
  `TRUNCATE ${table}`,
];

const code = (client: Client, sql: string) =>
  client.query('SAVEPOINT s').then(async () => {
    try {
      await client.query(sql);
      return 'allowed';
    } catch (error) {
      return (error as { code?: string }).code;
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT s');
    }
  });

describe.each([
  ['the application user', process.env.DATABASE_URL, PERMISSION],
  ['the table owner', process.env.MIGRATION_DATABASE_URL, APPEND_ONLY],
])('append-only tables, as %s', (_who, connectionString, expected) => {
  const db = new Client({ connectionString });

  beforeAll(async () => {
    await db.connect();
    await db.query('BEGIN');
  });
  afterAll(async () => {
    await db.query('ROLLBACK').catch(() => undefined);
    await db.end();
  });

  it.each(APPEND_ONLY_TABLES.flatMap(statements))('refuses: %s', async (sql) => {
    expect(await code(db, sql)).toBe(expected);
  });
});

describe('AuditService', () => {
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const audit = new AuditService();
  const orgId = randomUUID();
  afterAll(() => client.$disconnect());

  const entry = (overrides: Partial<AuditEntry> = {}): AuditEntry => ({
    orgId,
    actor: { id: randomUUID(), name: 'Ann', role: 'org_admin' },
    action: 'update',
    entityType: 'user',
    entityId: randomUUID(),
    summary: 'Changed a role',
    before: { role: 'manager', passwordHash: 'secret-value' },
    after: { role: 'org_admin' },
    request: { ip: '203.0.113.5', requestId: 'req-12345678' },
    ...overrides,
  });

  const UNDO = new Error('undo');
  /** Creates the organisation, runs `work`, then rolls everything back. */
  async function sandbox(work: (tx: Prisma.TransactionClient, use: (c: DbContext) => Promise<unknown>) => Promise<void>) {
    await expect(
      runInContext(client, { scope: 'platform' }, async (tx) => {
        await tx.organisation.create({ data: { id: orgId, name: 'T', email: 't@x.test', addressLine1: '1', city: 'L', postcode: 'SW1A 1AA', dueSoonDays: 60, seatLimit: 5 } });
        await work(tx, (c) =>
          tx.$executeRaw`SELECT set_config('app.scope', ${c.scope}, true), set_config('app.current_org_id', ${c.scope === 'tenant' ? c.orgId : ''}, true)`,
        );
        throw UNDO;
      }),
    ).rejects.toBe(UNDO);
  }

  it('records actor, role, entity, before and after, address and database time', async () => {
    await sandbox(async (tx, use) => {
      await use({ scope: 'tenant', orgId });
      const given = entry();
      await audit.record(tx, given);
      const [saved] = await tx.auditLog.findMany();
      expect(saved).toMatchObject({
        orgId, actorId: given.actor.id, actorName: 'Ann', actorRole: 'org_admin', action: 'update', entityType: 'user',
        entityId: given.entityId, summary: 'Changed a role', ip: '203.0.113.5', requestId: 'req-12345678',
        before: { role: 'manager', passwordHash: '[redacted]' }, after: { role: 'org_admin' },
      });
      const [{ same }] = await tx.$queryRaw<{ same: boolean }[]>`SELECT created_at = now()::timestamptz(3) AS same FROM audit_logs`;
      expect(same).toBe(true);
    });
  });

  it('ignores a back-dated time', async () => {
    await sandbox(async (tx, use) => {
      await use({ scope: 'tenant', orgId });
      await tx.auditLog.createMany({ data: [{ orgId, actorName: 'x', actorRole: 'system', action: 'create', entityType: 'user', summary: 's', ip: 'i', requestId: 'r', createdAt: new Date('2000-01-01') }] });
      const [saved] = await tx.auditLog.findMany();
      expect(saved.createdAt.getFullYear()).toBeGreaterThan(2000);
    });
  });

  it('lets the platform write a record it is not allowed to read', async () => {
    await sandbox(async (tx) => {
      await audit.record(tx, entry({ entityType: 'property', actor: { name: 'System', role: 'system' } }));
      expect(await tx.auditLog.count()).toBe(0);
    });
  });

  it('cannot write into another organisation', async () => {
    await expect(runInContext(client, { scope: 'tenant', orgId: randomUUID() }, (tx) => audit.record(tx, entry()))).rejects.toThrow();
  });

  it('refuses changes through the application client', async () => {
    await expect(
      runInContext(client, { scope: 'tenant', orgId }, (tx) => tx.auditLog.updateMany({ data: { summary: 'x' } })),
    ).rejects.toThrow(/permission denied/i);
    await expect(runInContext(client, { scope: 'tenant', orgId }, (tx) => tx.auditLog.deleteMany())).rejects.toThrow(/permission denied/i);
  });
});
