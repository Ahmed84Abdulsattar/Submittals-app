#!/usr/bin/env node
// Restore a backup made by scripts/db/backup.mjs into a NEW, EMPTY database (docs/data/database.md section 8).
//
//   1. create the new database, 2. docs/ops/db-roles.sql on it (server admin), 3. this script, 4. db-roles.sql again.
//
//   node scripts/db/restore.mjs --file backups/innovo_submittals-20261117-020000.dump --yes
//
// Environment:
//   DATABASE_URL                required, the NEW database to restore into, as innovo_migrator (it must hold no tables)
//   BACKUP_DOCKER_CONTAINER     run pg_restore / psql inside this container (the dump is streamed in)
//
// Why this shape (backup drill of 26 Nov 2026, docs/testing/database/report.md R1-R3):
// - No --clean: on a database prepared by db-roles.sql, `DROP EXTENSION pg_trgm` fails (the admin owns the extension).
//   The script refuses a database that already has tables instead, so nothing existing is overwritten.
// - Schemas and extensions that db-roles.sql already created (pgboss, pg_trgm) are skipped from the archive's list
//   (pg_restore -l / -L), with their comments; everything inside them is restored.
// - --no-privileges (the target's roles may differ): the grants come back with db-roles.sql step 4 (runtime grants of
//   the public schema AND of the job queue, default privileges). The script re-applies the public ones itself.
// - psql gets its options BEFORE the connection (-d): psql on Windows stops reading options at the first plain argument.
// After the restore it refreshes the KPI views, ANALYZEs, and prints row counts of the key tables and the newest sync run.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const fileIndex = argv.indexOf('--file');
const file = fileIndex >= 0 ? argv[fileIndex + 1] : undefined;
const confirmed = argv.includes('--yes');
const databaseUrl = process.env.DATABASE_URL;
const container = process.env.BACKUP_DOCKER_CONTAINER;

if (!databaseUrl) fail('DATABASE_URL is not set.');
if (!file) fail('Usage: node scripts/db/restore.mjs --file <backup.dump> --yes');
const path = resolve(file);
if (!existsSync(path)) fail(`Backup file not found: ${path}`);
const name = decodeURIComponent(new URL(databaseUrl).pathname.slice(1));
if (!confirmed) fail(`This restores ${path} into the NEW database "${name}". Stop the api and worker, then add --yes.`);

// A migrator-owned database FORCEs row-level security: restore and checks run as SYSTEM (ADR-0019).
const SYSTEM_OPTIONS = '-c app.user_role=SYSTEM';
const env = { ...process.env, PGOPTIONS: SYSTEM_OPTIONS };
const inContainer = (tool, args, stdio) =>
  spawnSync('docker', ['exec', '-i', '-e', `PGOPTIONS=${SYSTEM_OPTIONS}`, container, tool, ...args], { stdio, encoding: 'utf8' });

/** psql, options first; returns stdout (unaligned, tuples only when `quiet`). */
function psql(sql, quiet = true) {
  const args = ['-X', '-v', 'ON_ERROR_STOP=1', ...(quiet ? ['-A', '-t'] : []), '-c', sql, '-d', databaseUrl];
  const run = container ? inContainer('psql', args, ['ignore', 'pipe', 'inherit']) : spawnSync('psql', args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (run.status !== 0) fail(`psql failed (exit ${run.status ?? run.error?.message}).`);
  return run.stdout ?? '';
}

// 1. The target must be new: no table in public (db-roles.sql creates none there).
const tables = Number(psql(`SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm')`).trim());
if (tables !== 0) fail(`Database "${name}" already has ${tables} tables. Restore into a NEW database (docs/data/database.md section 8).`);

// 2. The archive's list without the schemas and extensions the target already has (created by db-roles.sql).
const existing = new Set(psql(`SELECT 'SCHEMA ' || nspname FROM pg_namespace WHERE nspname NOT LIKE 'pg\\_%' AND nspname <> 'information_schema'
  UNION ALL SELECT 'EXTENSION ' || extname FROM pg_extension`).split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
const listed = container
  ? inContainer('pg_restore', ['-l'], [openSync(path, 'r'), 'pipe', 'inherit'])
  : spawnSync('pg_restore', ['-l', path], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
if (listed.status !== 0) fail('pg_restore -l failed: is this a backup made by backup.mjs?');
const skipped = [];
const list = listed.stdout.split(/\r?\n/).map((line) => {
  const entry = /^\d+; \d+ \d+ (?:COMMENT - )?(SCHEMA|EXTENSION) (?:- )?(\S+)/.exec(line);
  if (entry === null || !existing.has(`${entry[1]} ${entry[2]}`)) return line;
  skipped.push(line.replace(/^\d+; \d+ \d+ /, ''));
  return `;${line}`;
});
const work = mkdtempSync(join(tmpdir(), 'innovo-restore-'));
const listFile = join(work, 'restore.list');
writeFileSync(listFile, `${list.join('\n')}\n`);
if (skipped.length > 0) console.log(`Already in the target, not restored: ${skipped.join('; ')}`);

// 3. Restore. --enable-row-security: required when the restoring role is a non-superuser owner (ADR-0019).
const restoreArgs = ['--no-owner', '--no-privileges', '--enable-row-security', '--exit-on-error', `--dbname=${databaseUrl}`];
let restore;
if (container) {
  const copy = spawnSync('docker', ['exec', '-i', container, 'sh', '-c', 'cat > /tmp/innovo-restore.list'], { input: list.join('\n') });
  if (copy.status !== 0) fail('Could not copy the restore list into the container.');
  const input = openSync(path, 'r');
  restore = inContainer('pg_restore', [...restoreArgs, '-L', '/tmp/innovo-restore.list'], [input, 'inherit', 'inherit']);
  closeSync(input);
} else {
  restore = spawnSync('pg_restore', [...restoreArgs, '-L', listFile, path], { stdio: ['ignore', 'inherit', 'inherit'], env });
}
rmSync(work, { recursive: true, force: true });
if (restore.status !== 0) fail(`pg_restore failed (exit ${restore.status ?? restore.error?.message}).`);

// 4. Runtime grants of the public schema, read models, statistics, then the counts for the operator.
console.log(psql(`
SELECT app_grant_runtime_privileges() WHERE to_regprocedure('public.app_grant_runtime_privileges()') IS NOT NULL;
SELECT refresh_kpi_views() WHERE to_regprocedure('public.refresh_kpi_views()') IS NOT NULL;
ANALYZE;
SELECT 'projects' AS what, count(*)::text AS value FROM projects
UNION ALL SELECT 'users', count(*)::text FROM users
UNION ALL SELECT 'submittal_rows (live)', count(*)::text FROM submittal_rows WHERE removed_at IS NULL AND retired_at IS NULL
UNION ALL SELECT 'month_snapshots', count(*)::text FROM month_snapshots
UNION ALL SELECT 'last sync run', coalesce(max(started_at)::text, 'none') FROM sync_runs;`, false));
console.log(`Restore finished. NEXT (required): the server admin runs docs/ops/db-roles.sql against "${name}" again: it re-applies the
job-queue grants and default privileges that a dump does not carry (without it the worker cannot take jobs). Then
\`prisma migrate deploy\` (applies migrations newer than the dump), start the api and worker, and sync each log.`);

function fail(message) {
  console.error(`restore: ${message}`);
  process.exit(1);
}
