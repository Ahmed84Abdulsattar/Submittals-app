// Building blocks of seed-volume.mjs: bounded concurrency, failure-tolerant loops, the resumable import of the generated
// workbooks through the production path (analyse + commit), the workbook generator call and the database facts.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { API_ROOT, PERF_VAR, readJson } from './common.mjs';
import { Histogram } from './histogram.mjs';
import { withClient } from './pg-roles.mjs';

export async function pool(items, size, work) {
  const results = [];
  let next = 0;
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index], index);
    }
  });
  await Promise.all(lanes);
  return results;
}

/** Runs `work` for every item; a failed call is counted by status (the volume extras must not lose a long import). */
export async function tolerant(items, size, work) {
  const failures = {};
  await pool(items, size, async (item, i) => {
    try {
      await work(item, i);
    } catch (error) {
      const key = String(error?.status ?? 'error');
      failures[key] = (failures[key] ?? 0) + 1;
      if (failures[key] === 1) console.warn(`[perf:seed] first failure (${key}): ${error instanceof Error ? error.message : error}`);
    }
  });
  return { attempted: items.length, failures };
}

/**
 * The workbooks of `projects` projects (deterministic: one sequential PRNG, so the first 40 projects of a 120-project set
 * equal the 40-project set made with the same seed and `today`). Generated once into var/perf/workbooks/.
 */
export function generateWorkbooks({ projects, seed, today, refs }) {
  const out = resolve(PERF_VAR, 'workbooks', `p${projects}-s${seed}${refs === undefined ? '' : `-r${refs.min}-${refs.max}`}`);
  if (!existsSync(resolve(out, 'manifest.json'))) {
    const tsx = resolve(API_ROOT, 'node_modules/tsx/dist/cli.mjs');
    const args = [tsx, resolve(import.meta.dirname, '../data/generate-workbooks.ts'), '--out', out, '--projects', String(projects), '--seed', String(seed),
      ...(today === undefined ? [] : ['--today', today]),
      ...(refs === undefined ? [] : ['--min-refs', String(refs.min), '--max-refs', String(refs.max)])];
    const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('workbook generation failed');
  }
  const manifest = readJson(resolve(out, 'manifest.json'));
  if (today !== undefined && manifest.today !== today) throw new Error(`${out} was generated for ${manifest.today}, not ${today}: delete it and re-run`);
  return { dir: out, manifest };
}

/** Commit time per 1,000 rows for the first and the last 10 % of the files: does an import slow down as the data grows? */
export function trendOf(trend) {
  const tenth = Math.max(1, Math.floor(trend.length / 10));
  const perK = (list) => Math.round(list.reduce((s, t) => s + t.commitMs, 0) / (list.reduce((s, t) => s + t.rows, 0) / 1000));
  return { firstMsPer1000Rows: perK(trend.slice(0, tenth)), lastMsPer1000Rows: perK(trend.slice(-tenth)), files: trend };
}

/**
 * Imports `files` (manifest entries) as the admin, `lanes` at a time. Resumable: `progress` ({ done: [...], projects: {} })
 * is saved through `save` after every file, and files already in `progress.done` are skipped, so a re-run after a crash
 * continues (re-committing a file is safe: a manual upload replaces the file version in use, it never adds rows twice).
 */
export async function importLogs({ admin, dir, files, progress, lanes, save }) {
  const done = new Set(progress.done.map((f) => f.file));
  const todo = files.filter((f) => !done.has(f.file));
  const wallStart = Date.now();
  await pool(todo, lanes, async (file) => {
    const bytes = readFileSync(resolve(dir, file.file));
    let t = performance.now();
    const analysis = await admin.upload('/imports/analyse', file.file, bytes);
    const analyseMs = performance.now() - t;
    if (analysis.outcome !== 'READY') throw new Error(`${file.file}: analysis ${analysis.outcome} ${analysis.code ?? ''}`);
    t = performance.now();
    const run = await admin.post(`/imports/${analysis.uploadId}/commit`, { logType: file.logType, projectCode: file.projectCode, projectName: file.projectName });
    progress.done.push({ file: file.file, rows: file.rows, analyseMs: Math.round(analyseMs), commitMs: Math.round(performance.now() - t), status: run.status });
    progress.projects[file.projectCode] = run.projectId;
    save(progress);
    if (progress.done.length % 15 === 0) console.log(`[perf:seed] ${progress.done.length}/${files.length} logs imported`);
  });
  const analyse = new Histogram();
  const commit = new Histogram();
  const statuses = {};
  for (const f of progress.done) {
    analyse.record(f.analyseMs);
    commit.record(f.commitMs);
    statuses[f.status] = (statuses[f.status] ?? 0) + 1;
  }
  return {
    projects: Object.entries(progress.projects).map(([code, id]) => ({ code, id })),
    imports: {
      files: files.length, rows: files.reduce((s, f) => s + f.rows, 0), lanes, wallSeconds: Math.round((Date.now() - wallStart) / 1000),
      busySeconds: Math.round(progress.done.reduce((s, f) => s + f.analyseMs + f.commitMs, 0) / 1000), statuses,
      analyseMs: analyse.summary(), commitMs: commit.summary(), commitTrend: trendOf(progress.done),
    },
  };
}

export function databaseFacts(superUrl) {
  return withClient(superUrl, async (client) => {
    const size = await client.query('SELECT pg_database_size(current_database())::bigint AS bytes');
    const counts = await client.query(`SELECT
      (SELECT count(*) FROM projects)::int AS projects, (SELECT count(*) FROM submittal_rows)::int AS submittal_rows,
      (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM issues)::int AS issues,
      (SELECT count(*) FROM comments)::int AS comments, (SELECT count(*) FROM month_snapshot_rows)::int AS snapshot_rows,
      (SELECT count(*) FROM sessions)::int AS sessions`);
    return { databaseMb: Math.round(Number(size.rows[0].bytes) / 1048576), ...counts.rows[0] };
  });
}
