// Throw-away PostgreSQL 16 cluster and client tools of the backup / DR drill (docs/testing/database/report.md, D63/D64).
// The server is embedded-postgres (the binaries the integration tests use, no admin rights); the client tools (pg_dump,
// pg_restore, psql) come from a PostgreSQL 16 client install: --pg-bin, PG_BIN, %LOCALAPPDATA%\Programs\pgsql-16\bin or
// PATH. Every child process gets an explicit DATABASE_URL: the CLIs of apps/api fall back to the dev database (54329) when
// it is missing, so a missing value is refused here before anything runs.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { delimiter, dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
export const API_ROOT = resolve(ROOT, 'apps/api');
export const apiRequire = createRequire(resolve(API_ROOT, 'package.json'));
export const pg = apiRequire('pg');

/** Ports of the developer's own processes: never touched by the drill. */
export const RESERVED_PORTS = [54329, 3000, 3100, 4000];
const exe = (name) => (process.platform === 'win32' ? `${name}.exe` : name);

/** The directory with pg_dump / pg_restore / psql (version 16 or newer: a dump must not be older than its server). */
export function findPgBin(explicit) {
  const candidates = [explicit, process.env.PG_BIN,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs', 'pgsql-16', 'bin'),
    ...(process.env.PATH ?? '').split(delimiter)].filter(Boolean);
  const found = candidates.find((dir) => ['pg_dump', 'pg_restore', 'psql'].every((t) => existsSync(join(dir, exe(t)))));
  if (found === undefined) throw new Error('pg_dump / pg_restore / psql not found: pass --pg-bin <dir> or set PG_BIN');
  const version = spawnSync(join(found, exe('pg_dump')), ['--version'], { encoding: 'utf8' }).stdout.trim();
  const major = Number(/(\d+)\.\d+/.exec(version)?.[1] ?? 0);
  if (major < 16) throw new Error(`${version} is older than the server (16): use the PostgreSQL 16 client tools`);
  return { dir: found, version };
}

export function freePort(preferred) {
  return new Promise((done, fail) => {
    if (RESERVED_PORTS.includes(preferred)) return fail(new Error(`port ${preferred} is reserved for development`));
    const probe = createServer();
    probe.once('error', () => fail(new Error(`port ${preferred} is in use; pass --port`)));
    probe.listen(preferred, '127.0.0.1', () => probe.close(() => done(preferred)));
  });
}

/** Starts a fresh cluster in `dir` (production-like durability: fsync stays on, so the timings are honest). */
export async function startCluster(dir, port) {
  mkdirSync(dir, { recursive: true });
  const password = randomBytes(18).toString('base64url');
  const server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password, port, persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => undefined, onError: () => undefined });
  await server.initialise();
  await server.start();
  const url = (database, user = 'postgres', pass = password) =>
    `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@127.0.0.1:${port}/${database}`;
  return { server, port, url, createDatabase: (name) => server.createDatabase(name), stop: () => server.stop() };
}

export async function withClient(url, work, options = '') {
  const client = new pg.Client({ connectionString: url, ...(options === '' ? {} : { options }) });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Environment of a child process: DATABASE_URL required and never the dev database; client tools first on PATH. */
export function childEnv(pgBin, databaseUrl, extra = {}) {
  if (!databaseUrl) throw new Error('refusing to start a child process without DATABASE_URL');
  if (RESERVED_PORTS.includes(Number(new URL(databaseUrl).port))) throw new Error('refusing a reserved port');
  // Windows names it "Path": a second "PATH" key would leave the child with two and an undefined winner.
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  return { ...process.env, [pathKey]: `${pgBin}${delimiter}${process.env[pathKey] ?? ''}`, DATABASE_URL: databaseUrl,
    NODE_ENV: 'production', ALLOWED_EMAIL_DOMAIN: 'innovogroup.com', ...extra };
}

/** Runs a command, returns { ms, stdout }; throws with its stderr when it fails. */
export function run(command, args, { env, cwd = ROOT, capture = true } = {}) {
  const started = performance.now();
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit',
    maxBuffer: 64 * 1024 * 1024 });
  const ms = Math.round(performance.now() - started);
  if (result.status !== 0) {
    throw new Error(`${[command, ...args].join(' ').slice(0, 200)} failed (exit ${result.status}):\n${result.stderr ?? ''}${result.stdout ?? ''}`);
  }
  return { ms, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

/** psql with ON_ERROR_STOP; the password travels in PGPASSWORD, not on the command line. */
export function psql(pgBin, url, args, extraEnv = {}) {
  const u = new URL(url);
  const password = decodeURIComponent(u.password);
  u.password = '';
  // Options first, the connection last (-d): psql on Windows stops reading options at the first plain argument.
  return run(join(pgBin, exe('psql')), ['-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args, '-d', u.toString()],
    { env: { ...process.env, PGPASSWORD: password, ...extraEnv } });
}

/** docs/ops/db-roles.sql, the go-live script, exactly as the server admin runs it (idempotent). */
export function applyDbRoles(pgBin, superUrl, passwords) {
  return psql(pgBin, superUrl, ['-v', `migrator_password=${passwords.migrator}`, '-v', `api_password=${passwords.api}`,
    '-v', `worker_password=${passwords.worker}`, '-f', resolve(ROOT, 'docs/ops/db-roles.sql')]);
}

export const exeOf = (pgBin, name) => join(pgBin, exe(name));
