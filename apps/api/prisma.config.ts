import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

/**
 * Prisma 7 CLI configuration: schema, migrations and the seed command. Prisma 7 does not read .env itself, so the repo
 * root `.env` is loaded here when it exists. `prisma validate` / `generate` work without a database. The fallback URL
 * is the local development database of `pnpm db:local` (never used by the running app, which requires DATABASE_URL).
 */
try {
  process.loadEnvFile(resolve(import.meta.dirname, '../../.env'));
} catch {
  // No .env file: rely on the process environment.
}

const DEV_DATABASE_URL = 'postgresql://innovo:innovo@localhost:54329/innovo';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx src/database/seed/run.ts',
  },
  datasource: { url: process.env['DATABASE_URL'] ?? DEV_DATABASE_URL },
});
