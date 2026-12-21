import { spawn, type ChildProcess } from 'node:child_process';
import { defineConfig } from 'tsdown';

/**
 * One build, two entry points (ADR-0014): dist/main.js (HTTP API) and dist/worker.js (pg-boss worker), shipped
 * in one image. Workspace packages export TypeScript source, so they are bundled; npm dependencies stay external
 * and are installed in the image. Decorator metadata (Nest DI) comes from tsconfig `emitDecoratorMetadata`.
 */

const ENV_FILE = '--env-file-if-exists=../../.env';

/** `pnpm dev`: after every rebuild, restart the API and the worker (DEV_PROCESSES=api or worker runs only one). */
const restartProcesses = (signal: AbortSignal): void => {
  const wanted = (process.env['DEV_PROCESSES'] ?? 'api,worker').split(',');
  const children: ChildProcess[] = wanted.map((name) =>
    spawn(process.execPath, ['--enable-source-maps', ENV_FILE, `dist/${name.trim() === 'worker' ? 'worker' : 'main'}.js`], {
      stdio: 'inherit',
    }),
  );
  signal.addEventListener('abort', () => children.forEach((child) => child.kill('SIGTERM')));
};

export default defineConfig({
  // db.js and sharepoint-check.js: operations CLIs of the same image (migrate, seed, first admin, SharePoint check; D58).
  entry: {
    main: 'src/main.ts',
    worker: 'src/worker.ts',
    db: 'src/database/seed/cli.ts',
    'sharepoint-check': 'src/sharepoint-check.ts',
    // Rebuilds the stored register index of every stale log (ADR-0029; first fill after the migration).
    'register-index': 'src/register-index-cli.ts',
    // The workbook reader thread (security review L7): loaded by the pool from dist/workbook-worker.js beside main.js.
    'workbook-worker': 'src/modules/importing/infrastructure/workbook-worker.ts',
  },
  format: 'esm',
  platform: 'node',
  target: 'node20',
  outDir: 'dist',
  fixedExtension: false,
  clean: true,
  sourcemap: true,
  dts: false,
  tsconfig: 'tsconfig.json',
  deps: { alwaysBundle: [/^@innovo\//], onlyBundle: false },
  onSuccess: async (_config, signal) => {
    if (process.argv.includes('--watch') || process.argv.includes('-w')) restartProcesses(signal);
  },
});
