import { PrismaPg } from '@prisma/adapter-pg';
import { DbContext } from '../../src/database/db-context';
import { Prisma, PrismaClient } from '../../src/generated/prisma/client';

/**
 * One real database transaction that stays open for a whole test file and is rolled back at the end.
 * `prisma` can stand in for PrismaService: its `$transaction` calls join the open transaction.
 */
export async function openSandbox() {
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  const UNDO = new Error('undo');
  let finish!: () => void;
  const finished = new Promise<void>((resolve) => (finish = resolve));
  let ready!: (tx: Prisma.TransactionClient) => void;
  const opened = new Promise<Prisma.TransactionClient>((resolve) => (ready = resolve));

  const running = client
    .$transaction(
      async (tx) => {
        ready(tx);
        await finished;
        throw UNDO;
      },
      { timeout: 120_000, maxWait: 10_000 },
    )
    .catch((error) => {
      if (error !== UNDO) throw error;
    });

  const tx = await opened;
  const prisma = new Proxy(tx as object, {
    get: (target, key) =>
      key === '$transaction'
        ? (work: (t: Prisma.TransactionClient) => unknown) => work(tx)
        : Reflect.get(target, key),
  });

  const use = (c: DbContext) =>
    tx.$executeRaw`SELECT set_config('app.scope', ${c.scope}, true), set_config('app.current_org_id', ${c.scope === 'tenant' ? c.orgId : ''}, true)`;

  return {
    tx,
    prisma,
    use,
    async close() {
      finish();
      await running;
      await client.$disconnect();
    },
  };
}
