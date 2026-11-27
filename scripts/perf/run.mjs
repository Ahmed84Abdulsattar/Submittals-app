#!/usr/bin/env node
// Measured runs against the local stack (stack.mjs up + seed-volume.mjs) or a remote deployment (Azure).
//
//   node scripts/perf/run.mjs scenarios [--only me,register] [--connections 10] [--duration 20s]
//   node scripts/perf/run.mjs load      [--concurrent 50] [--think 7.5] [--peak 2] [--duration 3m]   (D66; --employees 3000 --active 0.1 = sensitivity)
//   node scripts/perf/run.mjs stress    [--start <peak>] [--factor 1.5] [--max-rate 5000] [--duration 30s] [--mix pages|signin]
//   node scripts/perf/run.mjs capacity  [--connections 16,64] [--duration 60s]
//   node scripts/perf/run.mjs soak      [--duration 45m] [--segment 300] [--rate <req/s>]
//   node scripts/perf/run.mjs import    [--repeat 3]      (local only: one re-import timed + refresh_kpi_views() alone)
//
// Local: --name x1 (the stack). Remote: --base-url https://<host> --user <read-only test account> (password from the
// environment variable PERF_PASSWORD, never on the command line) [--sessions 10] [--connections 100]; remote runs skip
// writes (sign-in scenario, upload analyse). Results: var/perf/results/<kind>-<label>-<time>.json + .md.
import { resolve } from 'node:path';
import { cli, prng, readJson, readJsonIfExists, seconds, stackDir, stackFile, stateFile, writeJson } from './lib/common.mjs';
import { capacity, load, scenarios, soak, stress } from './lib/commands.mjs';
import { importCost } from './lib/import-cost.mjs';
import { login } from './lib/http.mjs';
import { discover } from './lib/mix.mjs';
import { saveResult } from './lib/report.mjs';
import { localSessions, remoteSessions } from './lib/sessions.mjs';

const { values, positionals } = cli({
  name: { type: 'string', default: 'x1' },
  label: { type: 'string' },
  'base-url': { type: 'string' },
  user: { type: 'string' },
  sessions: { type: 'string' },
  only: { type: 'string' },
  connections: { type: 'string' },
  duration: { type: 'string' },
  concurrent: { type: 'string' },
  employees: { type: 'string' },
  active: { type: 'string' },
  think: { type: 'string' },
  peak: { type: 'string' },
  start: { type: 'string' },
  factor: { type: 'string' },
  'max-rate': { type: 'string' },
  mix: { type: 'string', default: 'pages' },
  segment: { type: 'string' },
  rate: { type: 'string' },
  seed: { type: 'string', default: '11' },
  repeat: { type: 'string' },
  'no-signin': { type: 'boolean', default: false },
});
const COMMANDS = { scenarios, load, stress, capacity, soak, import: importCost };
const command = positionals[0];
if (COMMANDS[command] === undefined) throw new Error(`usage: run.mjs <${Object.keys(COMMANDS).join(' | ')}> [options]`);

const MEMBER_ROLES = ['ENGINEER', 'VIEWER', 'TECHNICAL_MANAGER'];
const ROLES = { mix: undefined, member: MEMBER_ROLES, admin: ['ADMIN'], writer: ['TECHNICAL_MANAGER', 'ENGINEER'] };

async function localContext() {
  const stack = readJson(stackFile(values.name));
  const state = readJson(stateFile(values.name));
  if (state.seeded !== true) throw new Error(`stack ${values.name} is not seeded: run seed-volume.mjs first`);
  const targetsFile = resolve(stackDir(values.name), 'targets.json');
  let targets = readJsonIfExists(targetsFile);
  if (targets === null) {
    targets = await discover(await login(stack.baseUrl, state.admin.email, state.admin.password));
    writeJson(targetsFile, targets);
  }
  const sessionsFor = (kind, count, fresh = false) =>
    localSessions({ name: values.name, baseUrl: stack.baseUrl, state, count, roles: ROLES[kind], cacheKey: fresh ? `${kind}-${count}-${Date.now()}` : `${kind}-${count}` });
  const signinAccounts = () => state.users.filter((u) => u.role !== 'ADMIN').slice(0, 40);
  return { remote: false, baseUrl: stack.baseUrl, stack, state, targets, sessionsFor, signinAccounts, label: values.label ?? `${values.name}-p${state.projects.length}-${stack.apiProcesses}api` };
}

async function remoteContext() {
  const baseUrl = values['base-url'].replace(/\/+$/, '');
  const email = values.user;
  const password = process.env.PERF_PASSWORD;
  if (email === undefined || password === undefined) throw new Error('remote runs need --user and the PERF_PASSWORD environment variable');
  const first = await login(baseUrl, email, password);
  const targets = await discover(first, { perProject: 8, maxProjects: 60 });
  let pool = null;
  const sessionsFor = async (_kind, count, fresh = false) => {
    const wanted = Math.min(count, Number(values.sessions ?? 10));
    if (pool === null || fresh || pool.length < wanted) pool = await remoteSessions({ baseUrl, email, password, count: wanted, projectIds: targets.projectIds });
    return pool.slice(0, wanted);
  };
  return { remote: true, baseUrl, stack: null, state: null, targets, sessionsFor, signinAccounts: () => [], label: values.label ?? new URL(baseUrl).hostname.split('.')[0] };
}

const ctx = values['base-url'] === undefined ? await localContext() : await remoteContext();
ctx.values = values;
ctx.seed = Number(values.seed);
ctx.rng = prng(ctx.seed);
ctx.durationS = (fallback) => (values.duration === undefined ? fallback : seconds(values.duration));
const startedAt = new Date().toISOString();
const { payload, markdown } = await COMMANDS[command](ctx);
const environment = ctx.stack === null
  ? { target: ctx.baseUrl }
  : { apiProcesses: ctx.stack.apiProcesses, worker: ctx.stack.worker, database: ctx.state.database, imports: { files: ctx.state.imports.files, rows: ctx.state.imports.rows } };
const base = saveResult(command, ctx.label, { command, label: ctx.label, startedAt, environment, options: values, ...payload }, markdown);
console.log(`\n${markdown}\n\n[perf] saved ${base}.json / .md`);
process.exit(0);
