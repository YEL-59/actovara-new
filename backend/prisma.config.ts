import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'node dist/database/seed/run.js' },
  // `generate` needs no database, so a missing URL must not fail here. The app validates it at start.
  // Migrations run as the table owner; the application's own user cannot change the schema.
  datasource: { url: process.env.MIGRATION_DATABASE_URL ?? '' },
});
