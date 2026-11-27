#!/usr/bin/env node
// Short laptop profile (D67, about 35 minutes after seeding): "laptop: early check for code bottlenecks, not production
// capacity". The official load, stress, scalability and soak runs are on the deployed Azure app (README, "Azure").
// Runs the steps below one after the other against a running, seeded local stack (data x1), each through run.mjs, so
// each step saves its own result in var/perf/results/; a failed step is reported and the next one still runs.
//
//   node scripts/perf/early-check.mjs [--name x1] [--skip soak,stress] [--soak 15m]
//
// Order: the soak runs before the stress ramp, so its memory trend is not coloured by an overload; the stress ramp is
// last and stops at the first clear failure (p95 > 2 s or errors > 1 %), followed by its recovery check.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { cli } from './lib/common.mjs';

const { values } = cli({
  name: { type: 'string', default: 'x1' },
  skip: { type: 'string', default: '' },
  soak: { type: 'string', default: '15m' },
});
const skip = values.skip.split(',').filter((s) => s !== '');

const STEPS = [
  ['scenarios', ['scenarios']],
  // Unloaded cost of one request of the portfolio-wide endpoints (one connection, no queueing).
  ['serial', ['scenarios', '--only', 'kpis.portfolio,register.portfolio,subcontractors', '--connections', '1', '--label', `${values.name}-serial`]],
  ['load', ['load', '--duration', '2m']],
  // Closed loop above the 10-connection database pool: shows queueing on the pool (PG connections peak per role).
  ['capacity', ['capacity', '--connections', '16,64', '--duration', '30s']],
  ['import', ['import', '--repeat', '3']],
  ['soak', ['soak', '--duration', values.soak, '--segment', '180']],
  ['stress', ['stress', '--duration', '20s']],
];

const run = resolve(import.meta.dirname, 'run.mjs');
const outcomes = [];
for (const [step, args] of STEPS) {
  if (skip.includes(step)) {
    outcomes.push({ step, status: 'skipped' });
    continue;
  }
  const started = Date.now();
  console.log(`\n[perf:early] ${step}: run.mjs ${args.join(' ')}`);
  const result = spawnSync(process.execPath, [run, ...args, '--name', values.name], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  process.stdout.write(result.stdout ?? '');
  const saved = /\[perf\] saved (.+?)\.json/.exec(result.stdout ?? '')?.[1] ?? null;
  outcomes.push({ step, status: result.status === 0 ? 'ok' : `failed (exit ${result.status})`, minutes: Math.round((Date.now() - started) / 6000) / 10, saved });
}
console.log('\n[perf:early] summary');
for (const o of outcomes) console.log(`  ${o.step.padEnd(10)} ${o.status}${o.minutes === undefined ? '' : `, ${o.minutes} min`}${o.saved ? `, ${o.saved}.md` : ''}`);
process.exit(outcomes.some((o) => o.status.startsWith('failed')) ? 1 : 0);
