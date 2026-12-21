// The REAL app on a throw-away database, for the checks that need it (contract-live.mjs, e2e-live.mjs):
//   1. fresh embedded PostgreSQL (var/contract-pg, port CONTRACT_PG_PORT or 54330, deleted before and after)
//   2. migrations + seed (reference lists and the first admin; its generated password is read from the seed output)
//   3. build the API once, start api (CONTRACT_API_PORT, default 4001) and worker
// Nothing here touches the development database or a running app.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { resolveDevEnv } from './dev-env.mjs';
import { stopTree } from './processes.mjs';

export const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const pgPort = Number.parseInt(process.env.CONTRACT_PG_PORT ?? '54330', 10);
export const apiPort = Number.parseInt(process.env.CONTRACT_API_PORT ?? '4001', 10);
/** The server clock the fixture numbers were made for (FIXED_TODAY: a test-only API setting, refused in production). */
export const reportDate = process.env.CONTRACT_REPORT_DATE ?? '2026-10-19';
const dataDir = resolve(ROOT, 'var/contract-pg');
const isWindows = process.platform === 'win32';

const quote = (a) => (/^[\w@./:=,-]+$/.test(a) ? a : `"${a.replaceAll('"', '\\"')}"`);
const pnpmCall = (args) => (isWindows ? { file: ['pnpm', ...args.map(quote)].join(' '), args: [], shell: true } : { file: 'pnpm', args, shell: false });

/** Runs `pnpm <args>` and returns its exit code. */
export const pnpmStatus = (args, env) => {
  const call = pnpmCall(args);
  return spawnSync(call.file, call.args, { env, shell: call.shell, cwd: ROOT, stdio: 'inherit' }).status ?? 1;
};

/** Runs `pnpm <args>`, stops everything when it fails; with `capture` its output is returned and not shown. */
export const pnpm = (args, env, capture = false) => {
  const call = pnpmCall(args);
  const result = spawnSync(call.file, call.args, { env, shell: call.shell, cwd: ROOT, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
  if (result.status !== 0) throw new Error(`pnpm ${args.join(' ')} failed (exit ${result.status})`);
  return result.stdout ?? '';
};

const children = [];
let postgres = null;
const cleanup = async () => {
  for (const child of children) stopTree(child);
  if (postgres !== null) await postgres.stop().catch(() => undefined);
  rmSync(dataDir, { recursive: true, force: true });
};

/** Starts a Node program that lives until the checks are over. */
export const startNode = (cwd, args, env) => void children.push(spawn(process.execPath, args, { cwd: resolve(ROOT, cwd), env, stdio: 'inherit' }));

export const waitFor = async (url, timeoutMs = 60_000) => {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not answer within ${timeoutMs / 1000}s`);
};

const startDatabase = async () => {
  rmSync(dataDir, { recursive: true, force: true });
  // UTF8 as production (Windows would default to WIN1252).
  postgres = new EmbeddedPostgres({ databaseDir: dataDir, user: 'innovo', password: 'innovo', port: pgPort, persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase('innovo_contract');
};

/** Database, API and worker up; returns the first admin and the environment the API runs with. */
const startStack = async (extraEnv) => {
  await startDatabase();
  const { env: base } = resolveDevEnv(process.env);
  const env = {
    ...base,
    NODE_ENV: 'development',
    PORT: String(apiPort),
    LOG_LEVEL: process.env.CONTRACT_LOG_LEVEL ?? 'warn',
    DATABASE_URL: `postgresql://innovo:innovo@127.0.0.1:${pgPort}/innovo_contract`,
    SHAREPOINT_ENABLED: 'false',
    BUSINESS_TIME_ZONE: 'UTC',
    FIXED_TODAY: reportDate,
    ALLOW_LOG_EDITS: 'true',
    // Never the developer's own storage: a test upload must not land in a real container.
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_PATH: resolve(dataDir, 'storage'),
    ...extraEnv,
  };
  pnpm(['--filter', '@innovo/api', 'db:deploy'], env);
  const seedOutput = pnpm(['--filter', '@innovo/api', 'db:seed'], env, true);
  const email = /e-mail:\s+(\S+)/.exec(seedOutput)?.[1];
  const password = /password:\s+(\S+)/.exec(seedOutput)?.[1];
  if (email === undefined || password === undefined) throw new Error('the seed did not print the first admin');
  pnpm(['--filter', '@innovo/api', 'build'], env);
  for (const entry of ['main', 'worker']) startNode('apps/api', ['--enable-source-maps', `dist/${entry}.js`], env);
  await waitFor(`http://127.0.0.1:${apiPort}/api/health`);
  return { env, admin: { email, password } };
};

/** Starts the app, runs `check` (its result is the exit code) and stops everything, also on an error or Ctrl+C. */
export const withLiveStack = (extraEnv, check) => {
  process.on('SIGINT', () => void cleanup().then(() => process.exit(130)));
  startStack(extraEnv)
    .then(check)
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      return 1;
    })
    .then(async (code) => {
      await cleanup();
      process.exit(code);
    });
};
