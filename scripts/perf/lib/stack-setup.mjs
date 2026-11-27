// First start of a performance stack: database roles (ADR-0019), migrations as the non-superuser migrator, the pg-boss
// schema, the reference lists and the first administrator, the same steps and order as the production migrate job
// (docker/api-entrypoint.sh `migrate`, then `admin-create`).
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_ROOT, readJsonIfExists, writeJson } from './common.mjs';
import { applyDbRoles, grantJobTables } from './pg-roles.mjs';

export const DATABASE = 'innovo_perf';
export const PERF_DIST = resolve(API_ROOT, 'var/perf-dist');
export const ADMIN_EMAIL = 'perf.admin@innovogroup.com';

const isWindows = process.platform === 'win32';
const random = () => randomBytes(32).toString('base64url');

/** Secrets of one throw-away stack, created once and kept in var/perf/<name>/secrets.json (git-ignored). */
export function stackSecrets(dir) {
  const file = resolve(dir, 'secrets.json');
  const saved = readJsonIfExists(file);
  if (saved !== null) return saved;
  const secrets = { migrator: random(), api: random(), worker: random(), sessionSecret: randomBytes(48).toString('base64url'), admin: null };
  writeJson(file, secrets);
  return secrets;
}

export const saveSecrets = (dir, secrets) => writeJson(resolve(dir, 'secrets.json'), secrets);

export const roleUrl = (pgPort, role, password) =>
  `postgresql://${role}:${encodeURIComponent(password)}@127.0.0.1:${pgPort}/${DATABASE}`;

/**
 * The API built once into apps/api/var/perf-dist (git-ignored), never into apps/api/dist, so a perf build cannot replace
 * the build another process or `pnpm dev` is running. Same tsdown config and entry points as the image.
 */
export function ensureBuild(force) {
  if (!force && existsSync(resolve(PERF_DIST, 'main.js'))) return;
  console.log('[perf:stack] building the API into apps/api/var/perf-dist ...');
  const args = ['--filter', '@innovo/api', 'exec', 'tsdown', '--out-dir', 'var/perf-dist'];
  const result = isWindows
    ? spawnSync(['pnpm', ...args].join(' '), { shell: true, stdio: 'inherit' })
    : spawnSync('pnpm', args, { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('the API build failed');
}

function runNode(args, env, capture = false) {
  const result = spawnSync(process.execPath, args, {
    cwd: API_ROOT,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.status !== 0) throw new Error(`node ${args.join(' ')} failed (exit ${result.status})`);
  return result.stdout ?? '';
}

/** Creates the database and everything the production migrate job creates; returns the admin's one-time password. */
export async function initialiseDatabase(postgres, superUrl, pgPort, secrets) {
  await postgres.createDatabase(DATABASE);
  await applyDbRoles(superUrl, DATABASE, secrets);
  const migratorEnv = {
    ...process.env,
    NODE_ENV: 'production',
    DATABASE_URL: roleUrl(pgPort, 'innovo_migrator', secrets.migrator),
    ALLOWED_EMAIL_DOMAIN: 'innovogroup.com',
  };
  console.log('[perf:stack] prisma migrate deploy (as innovo_migrator)');
  runNode([resolve(PERF_DIST, 'db.js'), 'migrate'], migratorEnv);
  console.log('[perf:stack] pg-boss migrate (as innovo_migrator)');
  runNode(['node_modules/pg-boss/dist/cli.js', 'migrate'], {
    ...migratorEnv,
    PGBOSS_DATABASE_URL: migratorEnv.DATABASE_URL,
    PGBOSS_SCHEMA: 'pgboss',
  });
  await grantJobTables(superUrl, DATABASE);
  console.log('[perf:stack] reference lists');
  runNode([resolve(PERF_DIST, 'db.js'), 'seed'], migratorEnv);
  const output = runNode([resolve(PERF_DIST, 'db.js'), 'admin:create', '--email', ADMIN_EMAIL, '--name', 'Perf Admin'], migratorEnv, true);
  const password = /password:\s+(\S+)/.exec(output)?.[1];
  if (password === undefined) throw new Error('admin:create did not print the one-time password');
  return { email: ADMIN_EMAIL, temporaryPassword: password };
}

/**
 * Production settings (NODE_ENV=production passes the production rules of apps/api/src/platform/config): strong random
 * secrets, https origin, absolute storage path, no FIXED_TODAY, runtime login without BYPASSRLS. Two deliberate
 * differences, both documented in the report: plain HTTP on 127.0.0.1 (TLS ends at the Azure ingress) and
 * LOGIN_RATE_LIMIT_PER_IP raised because every virtual user comes from one address.
 */
export function apiEnv({ dir, pgPort, apiPort, secrets, loginLimit, logLevel, role }) {
  const password = role === 'innovo_worker' ? secrets.worker : secrets.api;
  return {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(apiPort),
    LOG_LEVEL: logLevel,
    DATABASE_URL: roleUrl(pgPort, role, password),
    SESSION_SECRET: secrets.sessionSecret,
    ALLOWED_ORIGINS: 'https://submittals-perf.innovo.invalid',
    ALLOWED_EMAIL_DOMAIN: 'innovogroup.com',
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_PATH: resolve(dir, 'storage'),
    SHAREPOINT_ENABLED: 'false',
    JOBS_MIGRATE: 'false',
    BUSINESS_TIME_ZONE: 'Asia/Dubai',
    LOGIN_RATE_LIMIT_PER_IP: String(loginLimit),
    TRUST_PROXY: 'false',
    FIXED_TODAY: '',
  };
}
