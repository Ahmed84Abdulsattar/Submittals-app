// `run.mjs import` (local only, it writes): the cost of one import on the seeded data set. Re-imports one Shop Drawing
// log of the first project (`--repeat` times, analyse + commit as the admin, the production path) and then times the
// KPI read-model refresh on its own (`SELECT refresh_kpi_views()`: REFRESH MATERIALIZED VIEW CONCURRENTLY of
// mv_kpi_latest and mv_kpi_monthly over ALL projects, which every sync runs inside its transaction), so the report can
// say how much of a commit is the refresh and how it grows with the data. Resources sampled during the imports.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fmtMs, readJson } from './common.mjs';
import { Histogram } from './histogram.mjs';
import { login } from './http.mjs';
import { startMonitor } from './monitor.mjs';
import { withClient } from './pg-roles.mjs';

async function readModelFacts(superUrl) {
  return withClient(superUrl, async (client) => {
    const { rows } = await client.query(`SELECT
      (SELECT count(*) FROM submittal_rows)::int AS submittal_rows,
      (SELECT count(*) FROM mv_kpi_latest)::int AS mv_kpi_latest_rows,
      (SELECT count(*) FROM mv_kpi_monthly)::int AS mv_kpi_monthly_rows,
      pg_total_relation_size('mv_kpi_latest')::bigint AS mv_latest_bytes,
      pg_total_relation_size('mv_kpi_monthly')::bigint AS mv_monthly_bytes`);
    const r = rows[0];
    return { ...r, mv_latest_bytes: Number(r.mv_latest_bytes), mv_monthly_bytes: Number(r.mv_monthly_bytes) };
  });
}

async function timeRefresh(superUrl, times) {
  const hist = new Histogram();
  await withClient(superUrl, async (client) => {
    for (let i = 0; i < times; i += 1) {
      const t = performance.now();
      await client.query('SELECT refresh_kpi_views()');
      hist.record(performance.now() - t);
    }
  });
  return hist.summary();
}

export async function importCost(ctx) {
  if (ctx.remote) throw new Error('`import` writes: local stack only');
  const repeat = Number(ctx.values.repeat ?? 3);
  const dir = ctx.state.workbooks?.dir ?? resolve(ctx.state.sampleUpload, '..');
  const file = readJson(resolve(dir, 'manifest.json')).files.find((f) => f.logType === 'SD');
  const bytes = readFileSync(resolve(dir, file.file));
  const admin = await login(ctx.baseUrl, ctx.state.admin.email, ctx.state.admin.password);
  const before = await readModelFacts(ctx.stack.superUrl);
  const analyse = new Histogram();
  const commit = new Histogram();
  const statuses = {};
  const monitor = await startMonitor(ctx.stack);
  for (let i = 0; i < repeat; i += 1) {
    let t = performance.now();
    const analysis = await admin.upload('/imports/analyse', file.file, bytes);
    analyse.record(performance.now() - t);
    if (analysis.outcome !== 'READY') throw new Error(`${file.file}: analysis ${analysis.outcome}`);
    t = performance.now();
    const run = await admin.post(`/imports/${analysis.uploadId}/commit`, { logType: file.logType, projectCode: file.projectCode });
    commit.record(performance.now() - t);
    statuses[run.status] = (statuses[run.status] ?? 0) + 1;
  }
  const resources = await monitor.stop();
  const refresh = await timeRefresh(ctx.stack.superUrl, repeat);
  const after = await readModelFacts(ctx.stack.superUrl);
  const a = analyse.summary();
  const c = commit.summary();
  const markdown = [`### One import on the seeded data (${ctx.label}): ${file.file}, ${file.rows} rows, ${repeat} times`, '',
    '| Step | p50 ms | max ms |', '|---|---|---|',
    `| Analyse (upload, read, checks) | ${fmtMs(a.p50)} | ${fmtMs(a.max)} |`,
    `| Commit (sync, read models, KPI view refresh) | ${fmtMs(c.p50)} | ${fmtMs(c.max)} |`,
    `| refresh_kpi_views() alone (all projects) | ${fmtMs(refresh.p50)} | ${fmtMs(refresh.max)} |`, '',
    `- Rows in the database: ${after.submittal_rows}; mv_kpi_latest ${after.mv_kpi_latest_rows} rows (${Math.round(after.mv_latest_bytes / 1048576)} MB), mv_kpi_monthly ${after.mv_kpi_monthly_rows} rows (${Math.round(after.mv_monthly_bytes / 1048576)} MB).`,
    `- Commit statuses ${JSON.stringify(statuses)}; refresh share of the commit (p50): ${c.p50 ? Math.round((refresh.p50 / c.p50) * 100) : 'n/a'} %.`].join('\n');
  return { payload: { file, repeat, analyseMs: a, commitMs: c, refreshMs: refresh, statuses, before, after, resources }, markdown };
}
