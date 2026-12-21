import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

/**
 * Prisma 7 CLI configuration: schema, migrations and the seed command. Prisma 7 does not read .env itself, so the repo
 * root `.env` is loaded here when it exists. `prisma validate` / `generate` work without a database. The fallback URL
 * is the local development database of `pnpm db:local` (never used by the running app, which requires DATABASE_URL).
 */
try {
  process.loadEnvFile(resolve(import.meta.dirname, '../../.env'));
} catch (error) {
  // Only a missing .env is expected (the process environment is used then); an unreadable one must not pass silently.
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}

const DEV_DATABASE_URL = 'postgresql://innovo:innovo@localhost:54329/innovo';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx src/database/seed/cli.ts seed --admin',
  },
  datasource: { url: process.env['DATABASE_URL'] ?? DEV_DATABASE_URL },
});
