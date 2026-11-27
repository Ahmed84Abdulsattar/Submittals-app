#!/usr/bin/env node
// Local development PostgreSQL 16 WITHOUT admin rights, Docker or WSL (npm package `embedded-postgres`, which ships
// the PostgreSQL binaries for the platform). Runs in the foreground; stop it with Ctrl+C (or `pnpm db:local:stop`).
//
//   pnpm db:local
//
// Data directory: var/postgres (git-ignored). Port 54329 (override with LOCAL_PG_PORT). User and password
// innovo / innovo are for this DEV database only. The database `innovo` is created on first run.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';

const port = Number.parseInt(process.env.LOCAL_PG_PORT ?? '54329', 10);
const databaseDir = resolve(import.meta.dirname, '../../var/postgres');
const user = 'innovo';
const password = 'innovo';
const database = 'innovo';

// UTF8 as production (Windows would default to WIN1252). initdb runs only for a NEW data directory, so an existing
// cluster keeps its encoding (recreate it with pnpm db:local after a backup to switch).
const server = new EmbeddedPostgres({
  databaseDir, user, password, port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C'],
});
const firstRun = !existsSync(resolve(databaseDir, 'PG_VERSION'));
if (firstRun) await server.initialise();
await server.start();
if (firstRun) await server.createDatabase(database);

const url = `postgresql://${user}:${password}@localhost:${port}/${database}`;
console.log('');
console.log('Local PostgreSQL is running. Leave this window open; Ctrl+C stops it.');
console.log(`DATABASE_URL=${url}`);
console.log('Next, in another terminal: pnpm db:migrate  then  pnpm db:seed');

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping PostgreSQL ...');
  await server.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
