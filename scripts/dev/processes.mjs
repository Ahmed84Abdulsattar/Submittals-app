// Child-process helpers for the dev runner (Windows-safe: pnpm is a .cmd shim, process trees need taskkill).
import { spawn, spawnSync } from 'node:child_process';
import { connect } from 'node:net';

const isWindows = process.platform === 'win32';

/**
 * On Windows pnpm is a .cmd shim, which needs a shell; Node deprecates passing an args array together with
 * `shell: true` (DEP0190), so the command line is built here with each argument quoted when needed.
 */
const pnpm = (args, options) => {
  if (!isWindows) return { file: 'pnpm', args, options };
  const quoted = args.map((a) => (/^[\w@./:=,-]+$/.test(a) ? a : `"${a.replaceAll('"', '\\"')}"`));
  return { file: ['pnpm', ...quoted].join(' '), args: [], options: { ...options, shell: true } };
};

const spawnPnpm = (args, options) => {
  const call = pnpm(args, options);
  return spawn(call.file, call.args, call.options);
};

/** Starts `pnpm <args>` with the given environment; output goes to this terminal. */
export const startPnpm = (args, env, label) => {
  const child = spawnPnpm(args, { env, stdio: 'inherit' });
  child.on('exit', (code, signal) => {
    if (code !== 0 && code !== null && signal === null) console.error(`[dev] ${label} exited with code ${code}`);
  });
  return child;
};

/**
 * Starts `pnpm <args>` and resolves once a line of its output matches `ready` (output is forwarded). Rejects when the
 * process exits first or after `timeoutMs`.
 */
export const startPnpmUntil = (args, env, label, ready, timeoutMs) =>
  new Promise((resolvePromise, reject) => {
    const child = spawnPnpm(args, { env, stdio: ['ignore', 'pipe', 'inherit'] });
    const timer = setTimeout(() => reject(new Error(`[dev] ${label} not ready after ${timeoutMs / 1000}s`)), timeoutMs);
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      if (ready.test(chunk.toString())) {
        clearTimeout(timer);
        resolvePromise(child);
      }
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`[dev] ${label} exited (code ${code}) before it was ready`));
    });
  });

/** Runs `pnpm <args>` to completion; throws when it fails. */
export const runPnpm = (args, env, label) => {
  const call = pnpm(args, { env, stdio: 'inherit' });
  const result = spawnSync(call.file, call.args, call.options);
  if (result.status !== 0) throw new Error(`[dev] ${label} failed (exit code ${result.status})`);
};

/** Stops a child and everything it started (tsdown → node api/worker, next dev → workers). */
export const stopTree = (child) => {
  if (child.exitCode !== null || child.pid === undefined) return;
  if (isWindows) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGTERM');
};

/** Gives a child time to stop by itself (e.g. PostgreSQL after Ctrl+C), then stops it by force. */
export const stopGracefully = async (child, timeoutMs) => {
  if (child.exitCode !== null) return;
  if (!isWindows) child.kill('SIGINT');
  const exited = await new Promise((resolvePromise) => {
    const timer = setTimeout(() => resolvePromise(false), timeoutMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolvePromise(true);
    });
  });
  if (!exited) stopTree(child);
};

/** True when something accepts TCP connections on host:port. */
export const isListening = ({ host, port }) =>
  new Promise((resolvePromise) => {
    const socket = connect({ host, port });
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolvePromise(true);
    });
    socket.once('error', () => resolvePromise(false));
    socket.once('timeout', () => {
      socket.destroy();
      resolvePromise(false);
    });
  });
