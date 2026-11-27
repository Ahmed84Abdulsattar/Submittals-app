#!/usr/bin/env node
// `pnpm --filter @innovo/web test:contract:live`: runs the API contract suite (apps/web/src/shared/api/contract) against
// the REAL NestJS API on a throw-away embedded PostgreSQL, so the mock and the backend are held to one set of tests.
//
//   1. fresh embedded PostgreSQL (var/contract-pg, port CONTRACT_PG_PORT or 54330, deleted before and after)
//   2. migrations + seed (reference lists and the first admin; its generated password is read from the seed output)
//   3. build the API once, start api (CONTRACT_API_PORT, default 4001) and worker
//   4. vitest with apps/web/vitest.live.config.mjs; the exit code is vitest's
// Extra arguments are passed to vitest (e.g. `-t "lessons"`). Ctrl+C stops everything this script started.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { resolveDevEnv } from './dev-env.mjs';
import { stopTree } from './processes.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const pgPort = Number.parseInt(process.env.CONTRACT_PG_PORT ?? '54330', 10);
// The server clock the suite's fixture numbers were made for (FIXED_TODAY: a test-only API setting, refused in production).
const reportDate = process.env.CONTRACT_REPORT_DATE ?? '2026-10-19';
const apiPort = Number.parseInt(process.env.CONTRACT_API_PORT ?? '4001', 10);
const dataDir = resolve(ROOT, 'var/contract-pg');
const isWindows = process.platform === 'win32';

const quote = (a) => (/^[\w@./:=,-]+$/.test(a) ? a : `"${a.replaceAll('"', '\\"')}"`);
const pnpmArgs = (args) => (isWindows ? { file: ['pnpm', ...args.map(quote)].join(' '), args: [], shell: true } : { file: 'pnpm', args, shell: false });

const run = (args, env, capture = false) => {
  const call = pnpmArgs(args);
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

const waitForHealth = async (url, timeoutMs) => {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`the API did not answer ${url} within ${timeoutMs / 1000}s`);
};

const main = async () => {
  rmSync(dataDir, { recursive: true, force: true });
  // UTF8 as production (Windows would default to WIN1252).
  postgres = new EmbeddedPostgres({ databaseDir: dataDir, user: 'innovo', password: 'innovo', port: pgPort, persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'] });
  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase('innovo_contract');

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
    STORAGE_LOCAL_PATH: resolve(dataDir, 'storage'),
  };

  run(['--filter', '@innovo/api', 'db:deploy'], env);
  const seedOutput = run(['--filter', '@innovo/api', 'db:seed'], env, true);
  const email = /e-mail:\s+(\S+)/.exec(seedOutput)?.[1];
  const password = /password:\s+(\S+)/.exec(seedOutput)?.[1];
  if (email === undefined || password === undefined) throw new Error('the seed did not print the first admin');

  run(['--filter', '@innovo/api', 'build'], env);
  for (const entry of ['main', 'worker']) {
    children.push(spawn(process.execPath, ['--enable-source-maps', `dist/${entry}.js`], { cwd: resolve(ROOT, 'apps/api'), env, stdio: 'inherit' }));
  }
  await waitForHealth(`http://127.0.0.1:${apiPort}/api/health`, 60_000);

  const vitest = pnpmArgs(['--filter', '@innovo/web', 'exec', 'vitest', 'run', '--config', 'vitest.live.config.mjs', ...process.argv.slice(2)]);
  const result = spawnSync(vitest.file, vitest.args, {
    shell: vitest.shell,
    cwd: ROOT,
    stdio: 'inherit',
    env: {
      ...env,
      CONTRACT_API_URL: `http://127.0.0.1:${apiPort}/api`,
      CONTRACT_ADMIN_EMAIL: email,
      CONTRACT_ADMIN_PASSWORD: password,
      CONTRACT_REPORT_DATE: reportDate,
    },
  });
  return result.status ?? 1;
};

process.on('SIGINT', () => void cleanup().then(() => process.exit(130)));
main()
  .then(async (code) => {
    await cleanup();
    process.exit(code);
  })
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    await cleanup();
    process.exit(1);
  });
