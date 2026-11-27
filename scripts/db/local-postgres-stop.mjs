#!/usr/bin/env node
// Stops the local development PostgreSQL started by `pnpm db:local` (normally Ctrl+C in its window is enough).
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const databaseDir = resolve(import.meta.dirname, '../../var/postgres');
if (!existsSync(join(databaseDir, 'postmaster.pid'))) {
  console.log('Local PostgreSQL is not running.');
  process.exit(0);
}

// embedded-postgres (a dependency of the repo root) pulls in the platform package that holds the binaries.
const fromRoot = createRequire(resolve(import.meta.dirname, '../../package.json'));
const fromEmbedded = createRequire(fromRoot.resolve('embedded-postgres'));
const platform = process.platform === 'win32' ? 'windows' : process.platform;
let dir = dirname(fromEmbedded.resolve(`@embedded-postgres/${platform}-${process.arch}`));
while (!existsSync(join(dir, 'native')) && dirname(dir) !== dir) dir = dirname(dir);

const pgCtl = join(dir, 'native', 'bin', process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl');
const result = spawnSync(pgCtl, ['stop', '-D', databaseDir, '-m', 'fast'], { stdio: 'inherit' });
process.exit(result.status ?? 1);
