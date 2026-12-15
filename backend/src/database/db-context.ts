import type { Prisma, PrismaClient } from '../generated/prisma/client';

/** Who a transaction acts for (docs/14, section 2). Build it from the session or a token, never from request input. */
export type DbContext = { scope: 'tenant'; orgId: string } | { scope: 'platform' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs `work` in one transaction with the Row-Level Security context set. The settings are local to the
 * transaction, so a pooled connection never carries them to the next request.
 */
export function runInContext<T>(
  client: PrismaClient,
  context: DbContext,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
  options?: { timeout?: number; maxWait?: number },
): Promise<T> {
  const orgId = context.scope === 'tenant' ? context.orgId : '';
  if (context.scope === 'tenant' && !UUID.test(orgId)) {
    return Promise.reject(new Error('A tenant context needs a valid organisation id.'));
  }
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.scope', ${context.scope}, true), set_config('app.current_org_id', ${orgId}, true)`;
    return work(tx);
  }, options);
}
