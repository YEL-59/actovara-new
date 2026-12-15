/** Entry point of `npx prisma db seed` (build first: `npm run db:seed` does both). */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { validateEnv } from '../../config/env';
import { PrismaClient } from '../../generated/prisma/client';
import { demoAllowed, demoPassword } from './policy';
import { seedCatalogue, seedDemo } from './seed';

async function main(): Promise<void> {
  const env = validateEnv(process.env);
  // NODE_ENV is read raw: a missing value must not count as development.
  const demo = demoAllowed(process.env.NODE_ENV, env.DATABASE_URL, process.env.SEED_DEMO_DATA === 'true');
  const password = demo ? demoPassword(process.env.SEED_DEMO_PASSWORD) : null;
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
  try {
    console.log(`Document types created: ${await seedCatalogue(client)}`);
    if (!demo) {
      console.log('Demo data skipped: it is allowed only with NODE_ENV=development or test and a local database.');
      return;
    }
    await seedDemo(client, password);
    console.log(password ? 'Demo data ready. Users sign in with SEED_DEMO_PASSWORD.' : 'Demo data ready. SEED_DEMO_PASSWORD is not set, so new demo users cannot sign in.');
  } finally {
    await client.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
