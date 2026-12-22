#!/usr/bin/env node
// Production-like local stack for the performance tests (test plan; D60, D63). Foreground; stop with Ctrl+C or `down`.
//
//   node scripts/perf/stack.mjs up   [--name x1] [--api-processes 1] [--no-worker] [--build] [--gc]
//                                    [--pg-port 55433] [--api-port 4610] [--login-limit 10000] [--log-level warn]
//   node scripts/perf/stack.mjs down [--name x1]        # asks the running stack to stop, waits until it has
//   node scripts/perf/stack.mjs destroy [--name x1]     # deletes var/perf/<name> (database, files, secrets)
//
// up: embedded PostgreSQL 16 (var/perf/<name>/pg, kept between runs), on first start the production roles, migrations,
// pg-boss schema, reference lists and first admin (lib/stack-setup.mjs); then the API (NODE_ENV=production, login
// innovo_api, row-level security on) and the worker (login innovo_worker), each with the resource probe preloaded.
// Writes var/perf/<name>/stack.json for seed-volume.mjs and run.mjs. Never uses the dev ports 3000/3100/4000/54329.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { isListening, stopTree } from '../dev/processes.mjs';
import { cli, readJsonIfExists, sleep, stackDir, stackFile, writeJson } from './lib/common.mjs';
import { describeRoles, serverEncoding } from './lib/pg-roles.mjs';
import { apiEnv, DATABASE, ensureBuild, initialiseDatabase, PERF_DIST, saveSecrets, stackSecrets } from './lib/stack-setup.mjs';

const RESERVED_PORTS = [3000, 3100, 4000, 54329];
const { values, positionals } = cli({
  name: { type: 'string', default: 'x1' },
  'api-processes': { type: 'string', default: '1' },
  'no-worker': { type: 'boolean', default: false },
  build: { type: 'boolean', default: false },
  gc: { type: 'boolean', default: false },
  'pg-port': { type: 'string', default: '55433' },
  'api-port': { type: 'string', default: '4610' },
  'login-limit': { type: 'string', default: '10000' },
  'log-level': { type: 'string', default: 'warn' },
});
const command = positionals[0] ?? 'up';
const dir = stackDir(values.name);
const stopFlag = resolve(dir, 'stop.request');
const probeUrl = pathToFileURL(resolve(import.meta.dirname, 'lib/probe.mjs')).href;

async function freePort(port, what) {
  if (RESERVED_PORTS.includes(port)) throw new Error(`${what} port ${port} is reserved for development; pick another`);
  if (await isListening({ host: '127.0.0.1', port })) throw new Error(`${what} port ${port} is in use; pick another`);
  return port;
}

async function waitReady(url, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error(`no answer from ${url} within ${timeoutMs / 1000}s (see var/perf/${values.name}/logs)`);
}

function startNode(args, env, logName) {
  mkdirSync(resolve(dir, 'logs'), { recursive: true });
  const log = openSync(resolve(dir, 'logs', `${logName}.log`), 'a');
  return spawn(process.execPath, args, { cwd: resolve(PERF_DIST, '..', '..'), env, stdio: ['ignore', log, log] });
}

function probeEnv(env, label) {
  return { ...env, PERF_PROBE_FILE: resolve(dir, 'probe.jsonl'), PERF_PROBE_MS: '2000', PERF_PROBE_LABEL: label, PERF_PROBE_GC_MS: values.gc ? '60000' : '0' };
}

/** The embedded PostgreSQL cluster of the stack (created on the first run, kept between runs). */
function embeddedPostgres(pgPort, secrets) {
  return new EmbeddedPostgres({
    databaseDir: resolve(dir, 'pg'), user: 'innovo_perf_super', password: secrets.migrator.slice(0, 16), port: pgPort, persistent: true,
    // UTF8 like Azure Database for PostgreSQL (on Windows initdb would take the code page, WIN1252); new clusters only.
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'max_connections=300', '-c', 'shared_buffers=256MB', '-c', 'work_mem=8MB'],
    onLog: () => undefined,
  });
}

/** Starts the API (one process or a cluster) and, unless --no-worker, the worker; returns the child processes. */
function startApps(common, processes) {
  const execArgv = ['--enable-source-maps', '--import', probeUrl, ...(values.gc ? ['--expose-gc'] : [])];
  const api = apiEnv({ ...common, role: 'innovo_api' });
  const main = resolve(PERF_DIST, 'main.js');
  const children = [processes > 1
    ? startNode([resolve(import.meta.dirname, 'lib/cluster.mjs')], { ...api, PERF_API_ENTRY: main, PERF_API_PROCESSES: String(processes), PERF_WORKER_EXEC_ARGV: JSON.stringify(execArgv), ...probeEnv(api, 'api') }, 'api')
    : startNode([...execArgv, main], probeEnv(api, 'api-1'), 'api')];
  if (!values['no-worker']) {
    const worker = apiEnv({ ...common, role: 'innovo_worker' });
    children.push(startNode([...execArgv, resolve(PERF_DIST, 'worker.js')], probeEnv(worker, 'worker'), 'worker'));
  }
  return children;
}

/** Writes var/perf/<name>/stack.json, which the benchmarks read to find the stack. */
async function writeStackFile({ baseUrl, apiPort, pgPort, superUrl, processes, secrets, children }) {
  const dbUrl = new URL(superUrl);
  dbUrl.pathname = `/${DATABASE}`;
  writeJson(stackFile(values.name), {
    name: values.name, baseUrl, apiPort, pgPort, database: DATABASE, superUrl: dbUrl.toString(), apiProcesses: processes,
    worker: !values['no-worker'], gc: values.gc, loginLimit: Number(values['login-limit']), probeFile: resolve(dir, 'probe.jsonl'),
    admin: secrets.admin, pids: children.map((c) => c.pid), startedAt: new Date().toISOString(), roles: await describeRoles(dbUrl.toString()), encoding: await serverEncoding(dbUrl.toString()),
  });
}

/** Runs the started stack until the stop flag appears (`down`) or Ctrl+C. */
async function serve({ postgres, superUrl, pgPort, apiPort, processes, secrets, fresh }) {
  const children = [];
  const shutdown = async (code) => {
    for (const child of children) stopTree(child);
    await postgres.stop().catch(() => undefined);
    rmSync(stopFlag, { force: true });
    process.exit(code);
  };
  process.on('SIGINT', () => void shutdown(130));
  try {
    if (fresh) {
      secrets.admin = await initialiseDatabase(postgres, superUrl, pgPort, secrets);
      saveSecrets(dir, secrets);
    }
    const common = { dir, pgPort, apiPort, secrets, loginLimit: values['login-limit'], logLevel: values['log-level'] };
    children.push(...startApps(common, processes));
    const baseUrl = `http://127.0.0.1:${apiPort}`;
    await waitReady(`${baseUrl}/api/ready`, 90_000);
    await writeStackFile({ baseUrl, apiPort, pgPort, superUrl, processes, secrets, children });
    console.log(`[perf:stack] ${values.name} ready: ${baseUrl}/api (${processes} API process(es)${values['no-worker'] ? '' : ' + worker'}), PostgreSQL ${pgPort}`);
    for (const child of children) child.once('exit', (code) => console.error(`[perf:stack] process ${child.pid} exited (${code})`));
    for (;;) {
      await sleep(1000);
      if (existsSync(stopFlag)) await shutdown(0);
    }
  } catch (error) {
    console.error(`[perf:stack] ${error instanceof Error ? error.message : error}`);
    await shutdown(1);
  }
}

async function up() {
  const pgPort = await freePort(Number(values['pg-port']), 'PostgreSQL');
  const apiPort = await freePort(Number(values['api-port']), 'API');
  const processes = Number(values['api-processes']);
  mkdirSync(dir, { recursive: true });
  rmSync(stopFlag, { force: true });
  ensureBuild(values.build);
  const secrets = stackSecrets(dir);
  const fresh = !existsSync(resolve(dir, 'pg', 'PG_VERSION'));
  const postgres = embeddedPostgres(pgPort, secrets);
  if (fresh) await postgres.initialise();
  await postgres.start();
  const superUrl = `postgresql://innovo_perf_super:${secrets.migrator.slice(0, 16)}@127.0.0.1:${pgPort}/postgres`;
  await serve({ postgres, superUrl, pgPort, apiPort, processes, secrets, fresh });
}

async function down() {
  const stack = readJsonIfExists(stackFile(values.name));
  if (stack === null) return console.log('[perf:stack] no stack.json: nothing to stop');
  writeFileSync(stopFlag, new Date().toISOString());
  for (let i = 0; i < 60 && existsSync(stopFlag); i += 1) await sleep(1000);
  console.log(existsSync(stopFlag) ? '[perf:stack] the stack did not confirm; stop its window with Ctrl+C' : '[perf:stack] stopped');
}

if (command === 'up') await up();
else if (command === 'down') await down();
else if (command === 'destroy') {
  rmSync(dir, { recursive: true, force: true });
  console.log(`[perf:stack] removed ${dir}`);
} else throw new Error(`unknown command ${command} (up | down | destroy)`);
