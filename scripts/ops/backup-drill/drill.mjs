#!/usr/bin/env node
// Backup and disaster-recovery drill (test plan D63, owner decision D64): proves that a backup made by the production
// script restores into a NEW database with everything the app needs, and measures how long that takes (local RTO).
//
//   node scripts/ops/backup-drill/drill.mjs [--projects 40] [--rows 800] [--port 55441] [--pg-bin <dir>] [--keep]
//
// 1. A throw-away PostgreSQL 16 cluster (embedded-postgres, fsync on) on --port (never 54329 / 3000 / 3100 / 4000).
// 2. Source database built as production is (lib/prepare.mjs): db-roles.sql, migrate deploy, pg-boss migrate, reference
//    seed, first admin, then the volume data set (projects x SD / MS / AB x rows) and an engineer member of 10 projects.
// 3. Backup with scripts/db/backup.mjs (the nightly script) as innovo_migrator.
// 4. Restore with scripts/db/restore.mjs following docs/data/database.md section 8: (A) a NEW database, db-roles.sql,
//    restore.mjs (which also refreshes the KPI views and ANALYZEs), db-roles.sql again, migrate deploy (must be a no-op)
//    and migrate status. (B), only if A fails: the target only owned by the migrator, roles script after the restore.
// 5. Verify: row counts of every table, md5 of the key tables, policies, RLS flags, grants, functions, triggers,
//    indexes, constraints, views, KPI views, default privileges (lib/fingerprint.mjs); then the app logins
//    (lib/checks.mjs): sign-in, row-level security per role, worker job queue, append-only audit.
// Output: var/backup-drill/<timestamp>/result.json (git-ignored), a summary on stdout; exit 1 when a check fails.
import { spawnSync } from 'node:child_process';
import { rmSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { appChecks } from './lib/checks.mjs';
import { ROOT, applyDbRoles, childEnv, findPgBin, freePort, run, startCluster, withClient } from './lib/cluster.mjs';
import { differences, explainDifferences, fingerprint } from './lib/fingerprint.mjs';
import { migrateDeploy, prepareSource, randomSecret, roleUrls } from './lib/prepare.mjs';

const { values } = parseArgs({ options: {
  projects: { type: 'string', default: '40' }, rows: { type: 'string', default: '800' }, port: { type: 'string', default: '55441' },
  'pg-bin': { type: 'string' }, keep: { type: 'boolean', default: false },
} });
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const work = resolve(ROOT, 'var/backup-drill', stamp);
const log = (message) => console.log(`[drill ${new Date().toISOString().slice(11, 19)}] ${message}`);
const seconds = (ms) => Math.round(ms / 100) / 10;

/** scripts/db/backup.mjs as the migrator; returns the dump path, its size and the time. */
function backup(pgBin, migratorUrl) {
  const result = run(process.execPath, [resolve(ROOT, 'scripts/db/backup.mjs')],
    { env: childEnv(pgBin, migratorUrl, { BACKUP_DIR: resolve(work, 'backups'), BACKUP_RETENTION_DAYS: '14' }) });
  const file = /Backup written: (.+\.dump)/.exec(result.stdout)?.[1];
  if (file === undefined) throw new Error(`backup.mjs did not report a dump:\n${result.stdout}`);
  return { file, bytes: statSync(file).size, ms: result.ms };
}

/** Variant A: target prepared by the go-live roles script; B: only owned by the migrator (roles script afterwards). */
async function prepareTarget(cluster, pgBin, database, passwords, variant) {
  const started = performance.now();
  await cluster.createDatabase(database);
  const urls = roleUrls(cluster, database, passwords);
  if (variant === 'A') applyDbRoles(pgBin, urls.super, passwords);
  else {
    await withClient(urls.super, async (c) => {
      for (const sql of [`ALTER DATABASE ${database} OWNER TO innovo_migrator`, `REVOKE ALL ON DATABASE ${database} FROM PUBLIC`,
        `GRANT CONNECT, TEMPORARY ON DATABASE ${database} TO innovo_migrator`, `GRANT CONNECT ON DATABASE ${database} TO innovo_app`,
        'GRANT USAGE, CREATE ON SCHEMA public TO innovo_migrator', 'REVOKE CREATE ON SCHEMA public FROM PUBLIC']) await c.query(sql);
    });
  }
  return { urls, ms: Math.round(performance.now() - started) };
}

/** The runbook on a new database; returns the timings, or the error of the variant that failed. */
async function restoreInto(cluster, pgBin, dump, passwords, variant, sourcePrint) {
  const database = `innovo_restored_${variant.toLowerCase()}`;
  const steps = {};
  const target = await prepareTarget(cluster, pgBin, database, passwords, variant);
  steps.createAndPrepare = target.ms;
  try {
    steps.restore = run(process.execPath, [resolve(ROOT, 'scripts/db/restore.mjs'), '--file', dump, '--yes'],
      { env: childEnv(pgBin, target.urls.migrator) }).ms;
  } catch (error) {
    return { variant, database, ok: false, error: String(error.message).slice(0, 2000), steps };
  }
  const afterRestoreScript = differences(sourcePrint, await fingerprint(target.urls.super));
  // restore.mjs refreshes the KPI views and ANALYZEs itself; the runbook's step 4 re-applies the grants.
  steps.rolesScript = applyDbRoles(pgBin, target.urls.super, passwords).ms;
  steps.migrateDeploy = migrateDeploy(pgBin, target.urls.migrator).ms;
  steps.migrateStatus = migrateDeploy(pgBin, target.urls.migrator, 'status').ms;
  return { variant, database, ok: true, urls: target.urls, steps, afterRestoreScript };
}

async function verify(source, restored, sourcePrint, dump, pgBinDir) {
  const started = performance.now();
  const restoredPrint = await fingerprint(restored.urls.super);
  const diff = differences(sourcePrint, restoredPrint);
  const details = await explainDifferences(source.urls.super, restored.urls.super, diff);
  const checks = await appChecks(restored.urls, source);
  // restore.mjs must refuse a database that already holds data (no --clean, nothing existing is overwritten).
  const again = spawnSync(process.execPath, [resolve(ROOT, 'scripts/db/restore.mjs'), '--file', dump, '--yes'],
    { env: childEnv(pgBinDir, restored.urls.migrator), encoding: 'utf8' });
  checks.push({ name: 'restore.mjs refuses a database that already has tables', ok: again.status === 1 && /already has \d+ tables/.test(again.stderr),
    detail: `exit ${again.status}: ${again.stderr.trim().slice(0, 120)}` });
  return { diff, details, checks, ms: Math.round(performance.now() - started), counts: restoredPrint.counts };
}

async function main() {
  const pgBin = findPgBin(values['pg-bin']);
  const port = await freePort(Number(values.port));
  mkdirSync(work, { recursive: true });
  log(`client tools: ${pgBin.version} (${pgBin.dir}); cluster on 127.0.0.1:${port}; work dir ${work}`);
  const cluster = await startCluster(resolve(work, 'pgdata'), port);
  const passwords = { migrator: randomSecret(), api: randomSecret(), worker: randomSecret() };
  const result = { startedAt: new Date().toISOString(), pgTools: pgBin.version, projects: Number(values.projects), rowsPerLog: Number(values.rows) };
  try {
    const source = await prepareSource({ cluster, pgBin: pgBin.dir, database: 'innovo', passwords,
      projects: Number(values.projects), rowsPerLog: Number(values.rows), log });
    result.prepare = source.steps;
    const sourcePrint = await fingerprint(source.urls.super);
    result.source = { counts: sourcePrint.counts, catalog: sourcePrint.catalog };
    log(`source ready: ${sourcePrint.counts['public.submittal_rows']} submittal rows; backing up (scripts/db/backup.mjs)`);
    result.backup = backup(pgBin.dir, source.urls.migrator);
    log(`dump ${(result.backup.bytes / 1048576).toFixed(1)} MiB in ${seconds(result.backup.ms)} s; restoring (variant A)`);
    const startedRestore = performance.now();
    let restored = await restoreInto(cluster, pgBin.dir, result.backup.file, passwords, 'A', sourcePrint);
    result.restoreA = { ...restored, urls: undefined };
    if (!restored.ok) {
      log(`variant A failed: ${restored.error.split('\n').slice(0, 3).join(' | ')}; restoring (variant B)`);
      restored = await restoreInto(cluster, pgBin.dir, result.backup.file, passwords, 'B', sourcePrint);
      result.restoreB = { ...restored, urls: undefined };
    }
    if (!restored.ok) throw new Error(`restore failed in both variants: ${restored.error}`);
    const verified = await verify(source, restored, sourcePrint, result.backup.file, pgBin.dir);
    result.verify = verified;
    result.rto = { seconds: seconds(performance.now() - startedRestore), variant: restored.variant,
      note: 'from CREATE DATABASE of the target to the last app check passing (includes a failed variant A, if any)' };
    return report(result);
  } finally {
    writeFileSync(resolve(work, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
    await cluster.stop();
    if (!values.keep) rmSync(resolve(work, 'pgdata'), { recursive: true, force: true });
  }
}

function report(result) {
  const failed = result.verify.checks.filter((c) => !c.ok);
  log(`restore variant ${result.rto.variant}; RTO ${result.rto.seconds} s; steps ${JSON.stringify((result.restoreB ?? result.restoreA).steps)}`);
  log(`differences source -> restore: ${result.verify.diff.length === 0 ? 'none' : JSON.stringify(result.verify.diff)}`);
  if (result.verify.diff.length > 0) log(`details: ${JSON.stringify(result.verify.details)}`);
  for (const c of result.verify.checks) log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name} (${c.detail})`);
  log(`result: ${resolve(work, 'result.json')}`);
  return failed.length === 0 && result.verify.diff.length === 0 ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (error) => {
  console.error(`[drill] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
