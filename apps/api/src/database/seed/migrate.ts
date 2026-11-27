import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const API_PACKAGE = '@innovo/api';

/** The apps/api folder (holds prisma.config.ts and prisma/), found from the running file: works for src/ and dist/. */
export function findApiRoot(start: string): string {
  let dir = resolve(start);
  for (;;) {
    const manifest = join(dir, 'package.json');
    if (existsSync(manifest) && (JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string }).name === API_PACKAGE)
      return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`${API_PACKAGE} package.json not found above ${start}`);
    dir = parent;
  }
}

export type Spawner = (command: string, args: readonly string[], cwd: string) => Promise<number>;

const spawnInherit: Spawner = (command, args, cwd) =>
  new Promise((done, fail) => {
    const child = spawn(command, [...args], { cwd, stdio: 'inherit' });
    child.on('error', fail);
    child.on('exit', (code, signal) => done(code ?? (signal === null ? 1 : 128)));
  });

/**
 * Runs the Prisma CLI of the image (`prisma migrate deploy` / `migrate status`) with apps/api as working directory, so it
 * finds prisma.config.ts and prisma/migrations. Returns Prisma's exit code (0 = applied / up to date). Prisma itself takes
 * a PostgreSQL advisory lock, so two migrate jobs never run at once.
 */
export function runPrismaMigrate(
  command: 'deploy' | 'status',
  apiRoot: string,
  spawner: Spawner = spawnInherit,
): Promise<number> {
  const cli = createRequire(join(apiRoot, 'package.json')).resolve('prisma/build/index.js');
  return spawner(process.execPath, [cli, 'migrate', command], apiRoot);
}
