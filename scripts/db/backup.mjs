#!/usr/bin/env node
// Nightly PostgreSQL backup with retention (docs/data/database.md, "Backup and restore").
//
//   node scripts/db/backup.mjs
//
// Environment:
//   DATABASE_URL                required, the database to dump
//   BACKUP_DIR                  where dumps go (default ./backups, gitignored)
//   BACKUP_RETENTION_DAYS       delete dumps older than this many days (default 14)
//   BACKUP_DOCKER_CONTAINER     run pg_dump inside this container instead of the local pg_dump
//                               (dev compose: innovo-submittals-postgres)
//
// Writes a custom-format dump (pg_dump -Fc, compressed, restorable table by table) named
// <database>-YYYYMMDD-HHMMSS.dump, verifies it with pg_restore --list, then prunes old dumps.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync, unlinkSync, openSync, closeSync } from 'node:fs';
import { join, resolve } from 'node:path';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) fail('DATABASE_URL is not set.');

const backupDir = resolve(process.env.BACKUP_DIR ?? 'backups');
const retentionDays = Number.parseInt(process.env.BACKUP_RETENTION_DAYS ?? '14', 10);
if (!Number.isInteger(retentionDays) || retentionDays < 1) fail('BACKUP_RETENTION_DAYS must be a whole number >= 1.');
const container = process.env.BACKUP_DOCKER_CONTAINER;

const databaseName = decodeURIComponent(new URL(databaseUrl).pathname.slice(1)) || 'database';
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
const target = join(backupDir, `${databaseName}-${stamp}.dump`);
mkdirSync(backupDir, { recursive: true });

// The password stays in the URL passed to the child process only; it is never echoed.
// --enable-row-security: a non-superuser owner (innovo_migrator, FORCEd RLS, ADR-0019) dumps every row as SYSTEM.
const dumpArgs = ['--format=custom', '--no-owner', '--no-privileges', '--enable-row-security', `--dbname=${databaseUrl}`];
// A migrator-owned database FORCEs row-level security: the dump session says SYSTEM (ADR-0019; a superuser ignores it).
const SYSTEM_OPTIONS = '-c app.user_role=SYSTEM';
const command = container ? 'docker' : 'pg_dump';
const args = container ? ['exec', '-e', `PGOPTIONS=${SYSTEM_OPTIONS}`, container, 'pg_dump', ...dumpArgs] : dumpArgs;

const out = openSync(target, 'w');
const dump = spawnSync(command, args, { stdio: ['ignore', out, 'inherit'], env: { ...process.env, PGOPTIONS: SYSTEM_OPTIONS } });
closeSync(out);
if (dump.status !== 0) {
  safeUnlink(target);
  fail(`pg_dump failed (exit ${dump.status ?? dump.error?.message}). No backup was kept.`);
}

const input = openSync(target, 'r');
const verify = container
  ? spawnSync('docker', ['exec', '-i', container, 'pg_restore', '--list'], { stdio: [input, 'ignore', 'inherit'] })
  : spawnSync('pg_restore', ['--list', target], { stdio: ['ignore', 'ignore', 'inherit'] });
closeSync(input);
if (verify.status !== 0) {
  safeUnlink(target);
  fail('The dump could not be read back (pg_restore --list failed). It was deleted.');
}
console.log(`Backup written: ${target} (${(statSync(target).size / 1024 / 1024).toFixed(1)} MiB)`);

const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
for (const name of readdirSync(backupDir)) {
  if (!name.endsWith('.dump')) continue;
  const path = join(backupDir, name);
  if (statSync(path).mtimeMs < cutoff) {
    unlinkSync(path);
    console.log(`Removed old backup: ${name}`);
  }
}

function safeUnlink(path) {
  try {
    unlinkSync(path);
  } catch (error) {
    // Nothing to delete is fine; a file that cannot be deleted (locked, no permission) is reported.
    if (error.code !== 'ENOENT') console.error(`Could not delete ${path}: ${error.message}`);
  }
}

function fail(message) {
  console.error(`backup: ${message}`);
  process.exit(1);
}
