#!/usr/bin/env node
// Compares a restored database with the database it came from (run on Azure after a point-in-time or geo-restore,
// docs/testing/database/report.md section 2.4). Read-only. Both connections are the MIGRATOR of each server (the Azure
// admin is no superuser; the migrator owns the schema and, with app.user_role = SYSTEM, sees every row under FORCEd RLS).
//
//   read -rs SOURCE_DATABASE_URL && export SOURCE_DATABASE_URL     # postgresql://innovo_migrator:...@<old>/innovo_submittals?sslmode=require
//   read -rs RESTORED_DATABASE_URL && export RESTORED_DATABASE_URL # the same on the restored server
//   node scripts/ops/backup-drill/verify.mjs [--json out.json]
//
// Prints every catalog part that differs (policies, RLS flags, grants, functions, triggers, indexes, constraints, views,
// default privileges, extensions, migrations: all must be equal) and the row counts side by side (a point-in-time
// restore is older than the live server: counts may be lower, never a missing table). Exit 1 when a catalog part differs.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { differences, fingerprint } from './lib/fingerprint.mjs';

const { values } = parseArgs({ options: { json: { type: 'string' } } });
const SYSTEM = '-c app.user_role=SYSTEM';

async function main() {
  const source = process.env.SOURCE_DATABASE_URL;
  const restored = process.env.RESTORED_DATABASE_URL;
  if (!source || !restored) throw new Error('set SOURCE_DATABASE_URL and RESTORED_DATABASE_URL (migrator logins)');
  const [a, b] = [await fingerprint(source, SYSTEM), await fingerprint(restored, SYSTEM)];
  const diff = differences(a, b);
  const catalog = diff.filter((d) => d.part === 'catalog');
  for (const d of catalog) console.log(`DIFF catalog.${d.key}: source ${JSON.stringify(d.source)} restored ${JSON.stringify(d.restored)}`);
  console.log('table | source rows | restored rows');
  for (const table of Object.keys(a.counts)) console.log(`${table} | ${a.counts[table]} | ${b.counts[table] ?? 'MISSING'}`);
  const missing = Object.keys(a.counts).filter((t) => b.counts[t] === undefined);
  console.log(catalog.length === 0 && missing.length === 0 ? 'Catalog identical, every table present.' : `${catalog.length} catalog differences, ${missing.length} missing tables.`);
  if (values.json) writeFileSync(values.json, `${JSON.stringify({ diff, source: a.counts, restored: b.counts }, null, 2)}\n`);
  return catalog.length === 0 && missing.length === 0 ? 0 : 1;
}

main().then((code) => { process.exitCode = code; }, (error) => {
  console.error(`[verify] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
