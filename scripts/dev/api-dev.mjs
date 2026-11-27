#!/usr/bin/env node
// `pnpm dev` (with --web) / `pnpm dev:api`: local development without a .env file, admin rights or Docker.
// 1. environment = shell > the user's own .env (optional) > safe dev defaults (dev-env.mjs)
// 2. local PostgreSQL: db's embedded server (`pnpm db:local`) when DATABASE_URL was not given and it is not running
// 3. migrations (idempotent), then the API + worker in watch mode (apps/api `dev`), optionally the web app (mock API)
// Ctrl+C stops everything this runner started. ADR-0014 amendment A1.
import { isListening, runPnpm, startPnpm, startPnpmUntil, stopGracefully, stopTree } from './processes.mjs';
import { LOCAL_DB, resolveDevEnv } from './dev-env.mjs';

const withWeb = process.argv.includes('--web');
const apps = [];
let database = null;
let stopping = false;

const shutdown = async (code) => {
  if (stopping) return;
  stopping = true;
  for (const child of [...apps].reverse()) stopTree(child);
  if (database !== null) {
    // pg_ctl stop -m fast: a clean shutdown even when no Ctrl+C reached the database (e.g. a failed migration).
    try {
      runPnpm(['db:local:stop'], process.env, 'stop local PostgreSQL');
    } catch (error) {
      console.error(error instanceof Error ? error.message : error);
    }
    await stopGracefully(database, 20_000);
  }
  process.exit(code);
};
process.on('SIGINT', () => void shutdown(0));
process.on('SIGTERM', () => void shutdown(0));

const ensureLocalDatabase = async (env, defaulted) => {
  if (!defaulted.includes('DATABASE_URL')) {
    console.log('[dev] using DATABASE_URL from your shell or .env (no local database started)');
    return;
  }
  if (await isListening(LOCAL_DB)) {
    console.log(`[dev] local PostgreSQL already running on port ${LOCAL_DB.port}`);
    return;
  }
  console.log(`[dev] starting local PostgreSQL on port ${LOCAL_DB.port} (pnpm db:local)`);
  database = await startPnpmUntil(['db:local'], env, 'local PostgreSQL', /PostgreSQL is running/, 180_000);
};

const main = async () => {
  const { env, defaulted } = resolveDevEnv(process.env);
  console.log(`[dev] dev defaults used for: ${defaulted.join(', ') || '(none)'}`);
  await ensureLocalDatabase(env, defaulted);
  runPnpm(['--filter', '@innovo/api', 'db:deploy'], env, 'database migrations');
  apps.push(startPnpm(['--filter', '@innovo/api', 'dev'], env, 'api + worker'));
  if (withWeb) apps.push(startPnpm(['--filter', '@innovo/web', 'dev'], env, 'web'));
  const web = withWeb ? ' · web http://localhost:3000 (mock API)' : '';
  console.log(`[dev] building and starting: API http://localhost:${env.PORT}/api/health · docs /api/docs${web}`);
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  void shutdown(1);
});
