// Shared helpers of the performance harness (scripts/perf): paths, CLI parsing, durations, small file helpers.
// Everything the harness writes goes to var/perf/ (git-ignored); only summaries are copied to docs/testing/performance/.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const API_ROOT = resolve(ROOT, 'apps/api');
export const PERF_VAR = resolve(ROOT, 'var/perf');

/** One stack = one data set (e.g. `x1` = 40 projects, `x3` = 120 projects); its own PostgreSQL directory and state. */
export const stackDir = (name) => resolve(PERF_VAR, name);
export const stackFile = (name) => resolve(stackDir(name), 'stack.json');
export const stateFile = (name) => resolve(stackDir(name), 'state.json');
export const resultsDir = () => resolve(PERF_VAR, 'results');

/** Packages of apps/api (pg, tsx) resolved from there: the repository root does not depend on them. */
export const apiRequire = createRequire(resolve(API_ROOT, 'package.json'));

export const cli = (options, argv = process.argv.slice(2)) =>
  parseArgs({ args: argv, options, allowPositionals: true, strict: true });

/** "90", "90s", "15m", "8h", "500ms" to seconds. */
export function seconds(text) {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/.exec(String(text).trim());
  if (match === null) throw new Error(`not a duration: ${text} (use 90s, 15m, 8h)`);
  const value = Number(match[1]);
  const unit = match[2] ?? 's';
  return unit === 'ms' ? value / 1000 : unit === 'm' ? value * 60 : unit === 'h' ? value * 3600 : value;
}

export const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJsonIfExists(file) {
  return existsSync(file) ? readJson(file) : null;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Deterministic PRNG (mulberry32): the same seed gives the same data set and the same request mix. */
export function prng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
    /** Picks a key of `weights` ({ key: weight }) proportionally. */
    weighted: (weights) => {
      const entries = Object.entries(weights);
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let roll = next() * total;
      for (const [key, w] of entries) {
        roll -= w;
        if (roll < 0) return key;
      }
      return entries[entries.length - 1][0];
    },
  };
}

export const timestamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

export const fmtMs = (ms) => (ms === null || ms === undefined || Number.isNaN(ms) ? 'n/a' : ms >= 100 ? `${Math.round(ms)}` : ms.toFixed(1));
export const fmtPct = (fraction) => `${(fraction * 100).toFixed(2)} %`;
export const mb = (bytes) => Math.round(bytes / 1048576);
