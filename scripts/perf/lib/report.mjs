// Markdown tables of bench results (pasted into docs/testing/performance/report.md) and the result files.
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { fmtMs, resultsDir, timestamp, writeJson } from './common.mjs';

const table = (head, rows) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

/** API processes summed (cluster) for CPU; the largest RSS of one process. */
function apiResources(result) {
  const procs = Object.entries(result.resources?.processes ?? {}).filter(([label]) => label.startsWith('api'));
  if (procs.length === 0) return { cpu: 'n/a', rss: 'n/a' };
  return {
    cpu: `${procs.reduce((s, [, p]) => s + p.cpuPctAvg, 0)} % (max ${Math.max(...procs.map(([, p]) => p.cpuPctMax))})`,
    rss: `${Math.max(...procs.map(([, p]) => p.rssMbMax))} MB`,
  };
}

export const errPct = (rate) => `${(rate * 100).toFixed(2)} %`;

export function stepTable(results, labelOf = (r) => r.title) {
  return table(
    ['Step', 'Conns', 'Target req/s', 'Achieved req/s', 'p50 ms', 'p95 ms', 'p99 ms', 'max ms', 'Errors', 'API CPU (1 core = 100 %)', 'API RSS max', 'PG conns peak', 'PG cores'],
    results.map((r) => {
      const api = apiResources(r);
      return [labelOf(r), r.connections, r.targetRps ?? 'max', r.rps, fmtMs(r.latency.p50), fmtMs(r.latency.p95), fmtMs(r.latency.p99), fmtMs(r.latency.max),
        errPct(r.errors.rate), api.cpu, api.rss, r.resources?.pgConnectionsPeak?.total ?? 'n/a', r.resources?.postgresCores ?? 'n/a'];
    }),
  );
}

export function routeTable(result) {
  return table(
    ['Route', 'Requests', 'p50 ms', 'p95 ms', 'p99 ms', 'max ms', 'Errors', 'Statuses'],
    Object.entries(result.routes).map(([route, r]) => [route, r.count, fmtMs(r.p50), fmtMs(r.p95), fmtMs(r.p99), fmtMs(r.max), r.errors,
      Object.entries(r.statuses).map(([s, n]) => `${s}:${n}`).join(' ')]),
  );
}

/** Writes var/perf/results/<kind>-<label>-<time>.json and .md; returns the base path. */
export function saveResult(kind, label, payload, markdown) {
  const base = resolve(resultsDir(), `${kind}-${label}-${timestamp()}`);
  writeJson(`${base}.json`, payload);
  writeFileSync(`${base}.md`, `${markdown}\n`);
  return base;
}
