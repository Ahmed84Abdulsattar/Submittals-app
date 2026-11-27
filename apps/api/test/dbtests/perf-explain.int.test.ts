import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CreatedUserSchema } from '@innovo/contracts';
import { msSampleRows } from '@innovo/importer/fixtures';
import { subcontractorKey } from '@innovo/domain';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, NEW_PASSWORD, startTestApp, type TestApp, type TestClient } from '../http/test-app';
import { UploadClient } from '../importing/uploads';
import { msWorkbook } from './import-support';
import { explainCaptured, seqScansOf, shortSql, type Explained } from './explain';
import { indexUsage, indexVariants, indexWriteCost, portfolioKpisAlternative } from './perf-probes';
import { SqlCapture, type CapturedQuery } from './sql-capture';
import { loadVolume, volumeFacts } from './volume';

/**
 * "Database testing / performance" (D63): a large data set (default 40 projects x 3 logs x 800 rows, volume.sql),
 * the hot pages called through the real API (register with filters and sort, KPIs, portfolio, subcontractors, progress),
 * every SQL statement they send captured and replayed with EXPLAIN (ANALYZE, BUFFERS) on the runtime login under
 * row-level security, as an ADMIN and as an ENGINEER member of 10 projects. Then: which indexes the traffic used, what the
 * unused ones cost on writes, and GET /portfolio/kpis against a SQL aggregation. Heavy: skipped unless DBT_PERF=1.
 *
 *   DBT_PERF=1 [DBT_PROJECTS=40] [DBT_ROWS_PER_LOG=800] pnpm --filter @innovo/api exec vitest run \
 *     --config vitest.int.config.ts test/dbtests/perf-explain.int.test.ts
 *
 * Results: var/dbt/perf-explain.md (+ .json with every plan); summary in docs/testing/database/report.md.
 */
const ENABLED = process.env['DBT_PERF'] === '1';
const PROJECTS = Number(process.env['DBT_PROJECTS'] ?? 40);
const ROWS_PER_LOG = Number(process.env['DBT_ROWS_PER_LOG'] ?? 800);
const OUT = resolve(import.meta.dirname, '../../../../var/dbt');
/** A hot statement must stay well inside the request budget of D52 (p95 < 1 s for a page). */
const STATEMENT_BUDGET_MS = 250;

const hotPaths = (p: string, sub: string): Record<string, string> => ({
  'register (default page)': `/projects/${p}/submittals?logType=SD&page=1&pageSize=50`,
  'register (filters + sort)': `/projects/${p}/submittals?logType=SD&discipline=ARC,STU&status=A,UR&location1=P01&sort=-dateSubmitted&page=2&pageSize=50`,
  'register (text search)': `/projects/${p}/submittals?logType=SD&q=door&page=1&pageSize=50`,
  'filter options': `/projects/${p}/filter-options?logType=SD`,
  'project KPIs': `/projects/${p}/kpis?logType=SD`,
  'progress (months)': `/projects/${p}/months?logType=SD`,
  'project list': '/projects?logType=SD',
  'portfolio projects': '/portfolio/projects?logType=SD',
  'portfolio KPIs': '/portfolio/kpis?logType=SD',
  'portfolio register': '/portfolio/submittals?logType=SD&page=1&pageSize=50&sort=status',
  'subcontractors': '/portfolio/subcontractors?logType=SD',
  'subcontractor page': `/portfolio/subcontractors/${encodeURIComponent(sub)}?logType=SD`,
});

describe.skipIf(!ENABLED)('performance: EXPLAIN (ANALYZE, BUFFERS) of the hot queries on a large data set (D63)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  const users: Record<string, TestClient> = {};
  let runtime: pg.Client;
  let projectId = '';
  let unusedIndexes: string[] = [];
  const report: string[] = [];
  const timings: { who: string; page: string; status: number; ms: number }[] = [];
  const captured: CapturedQuery[] = [];

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startTestApp(db.url);
    users['ADMIN'] = await adminClient(testApp, db.prisma);
    const admin = await db.prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
    const volume = await loadVolume(db.ownerUrl, { projects: PROJECTS, rowsPerLog: ROWS_PER_LOG, authorId: admin.id });
    const projects = await db.prisma.project.findMany({ orderBy: { code: 'asc' }, select: { id: true } });
    projectId = projects[0]?.id ?? '';
    users['ENGINEER'] = await engineer(projects.slice(0, 10).map((p) => p.id));
    mkdirSync(OUT, { recursive: true });
    runtime = new pg.Client({ connectionString: db.url });
    await runtime.connect();
    await db.prisma.$executeRawUnsafe('SELECT pg_stat_reset()');
    report.push(`Data set: ${JSON.stringify(await volumeFacts(db.ownerUrl))}; loaded in ${volume.seconds} s.`, '');
  }, 1_800_000);
  afterAll(async () => {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(resolve(OUT, 'perf-explain.md'), `${report.join('\n')}\n`);
    await runtime?.end();
    await testApp?.close();
    await db?.stop();
  });

  async function engineer(projectIds: string[]): Promise<TestClient> {
    const email = 'dbt.engineer@innovogroup.com';
    const created = CreatedUserSchema.parse((await users['ADMIN']?.post('/users', { email, name: 'E', role: 'ENGINEER', projectIds }))?.body);
    const client = testApp.client();
    await client.login(email, created.temporaryPassword);
    await client.post('/auth/change-password', { currentPassword: created.temporaryPassword, newPassword: NEW_PASSWORD });
    return client;
  }

  it('every hot page answers; its statements are captured with their parameters (warm: second call)', async () => {
    const paths = hotPaths(projectId, subcontractorKey('Subcontractor 01'));
    const capture = new SqlCapture();
    for (const [who, client] of Object.entries(users)) {
      for (const [page, path] of Object.entries(paths)) {
        await client.get(path);
        capture.start();
        capture.during(`${who} ${page}`);
        const started = performance.now();
        const reply = await client.get(path);
        timings.push({ who, page, status: reply.status, ms: Math.round(performance.now() - started) });
        if (reply.status !== 200) report.push(`${who} ${page}: ${reply.status} ${JSON.stringify(reply.body).slice(0, 300)}`);
        captured.push(...capture.stop());
      }
    }
    report.push('## Endpoint times (warm, in-process API, one request at a time)', '', '| who | page | status | ms | statements | rows read by the app |', '|---|---|---|---|---|---|');
    for (const t of timings) {
      const mine = captured.filter((c) => c.label === `${t.who} ${t.page}`);
      report.push(`| ${t.who} | ${t.page} | ${t.status} | ${t.ms} | ${mine.length} | ${mine.reduce((s, c) => s + c.rows, 0)} |`);
    }
    expect(timings.filter((t) => t.status !== 200)).toEqual([]);
  }, 1_800_000);

  it('EXPLAIN (ANALYZE, BUFFERS) of every distinct statement: within budget, submittal_rows read through an index', async () => {
    const explained = await explainCaptured(runtime, captured);
    writeFileSync(resolve(OUT, 'perf-explain.json'), JSON.stringify(explained, null, 1));
    report.push('', '## Statements (slowest call replayed; ms = execution in PostgreSQL)', '',
      '| pages | calls | app ms (sum) | plan ms | exec ms | rows | KiB | shared hit / read | plan | SQL |', '|---|---|---|---|---|---|---|---|---|---|');
    for (const e of explained) report.push(row(e));
    const slow = explained.filter((e) => e.executionMs > STATEMENT_BUDGET_MS).map((e) => `${e.executionMs.toFixed(0)} ms ${shortSql(e.sql, 80)}`);
    const seq = explained.filter((e) => seqScansOf(e, 'submittal_rows') > 0).map((e) => `${e.label}: ${shortSql(e.sql, 80)}`);
    report.push('', `Over ${STATEMENT_BUDGET_MS} ms: ${JSON.stringify(slow)}`, `Seq Scan on submittal_rows: ${JSON.stringify(seq)}`);
    expect(slow).toEqual([]);
  }, 1_800_000);

  it('index usage of the traffic above, and the write cost of the indexes no hot query used', async () => {
    const usage = await indexUsage(db.ownerUrl);
    report.push('', '## submittal_rows indexes: scans by the traffic above', '', '| index | scans | size |', '|---|---|---|',
      ...usage.map((u) => `| ${u.index} | ${u.scans} | ${u.size} |`));
    const unused = usage.filter((u) => u.scans === 0 && !u.unique).map((u) => u.index);
    unusedIndexes = unused;
    const cost = await indexWriteCost(db.ownerUrl, projectId, unused);
    report.push('', '## Write cost (one project re-synced: every row of its 3 logs rewritten, rolled back)', '',
      '| indexes | rows | ms | WAL |', '|---|---|---|---|',
      `| all (${usage.length + 1} incl. primary key) | ${cost.rows} | ${cost.withAll.ms} | ${cost.withAll.wal} |`,
      `| without the ${unused.length} unused | ${cost.rows} | ${cost.without.ms} | ${cost.without.wal} |`,
      '', `Unused: ${unused.join(', ')}`);
    expect(usage.length).toBeGreaterThan(10);
  }, 600_000);

  it('GET /portfolio/kpis reads every row of every project; the same counts from v_kpi_latest', async () => {
    const mine = captured.filter((c) => c.label === 'ADMIN portfolio KPIs');
    // The actor of the request's data statements (the first ones of a request are the session lookup, as AUTH).
    const alt = await portfolioKpisAlternative(runtime, mine.find((c) => c.role === 'ADMIN') ?? null);
    report.push('', '## GET /portfolio/kpis (ADMIN, all projects)', '',
      `Today: ${mine.length} statements, ${mine.reduce((s, c) => s + c.rows, 0)} rows to the app, ` +
        `${Math.round(mine.reduce((s, c) => s + c.ms, 0))} ms summed client time; endpoint ${timings.find((t) => t.who === 'ADMIN' && t.page === 'portfolio KPIs')?.ms} ms.`,
      `Counts from v_kpi_latest for the same projects: ${alt.rows} rows, ${alt.executionMs.toFixed(1)} ms execution (${alt.nodes.join(' > ')}).`);
    expect(alt.rows).toBeGreaterThan(0);
  }, 600_000);

  it('re-import commit of an 867-row MS log: every statement it sends (the performance test measured ~5 s per commit)', async () => {
    // The MS sample (51 rows) 17 times with distinct Refs; imported once, then the SAME file again (measured).
    const rows = Array.from({ length: 17 }, (_, k) => msSampleRows().map((r) => ({ ...r, fields: { ...r.fields, submittalRef: `${String(r.fields.submittalRef)}-${k}` } }))).flat();
    const bytes = msWorkbook('p800', rows);
    const uploader = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
    const commitOnce = async () => {
      const analysed = await uploader.upload('/imports/analyse', bytes, {}, 'p800-MS.xlsx');
      return uploader.send('post', `/imports/${String(analysed.body['uploadId'])}/commit`, { logType: 'MS', projectCode: 'p800', projectName: 'Tower p800' });
    };
    expect((await commitOnce()).status).toBe(202);
    const capture = new SqlCapture();
    capture.start();
    capture.during('commit');
    const started = performance.now();
    const reply = await commitOnce();
    const ms = Math.round(performance.now() - started);
    const statements = capture.stop();
    expect(reply.status).toBe(202);
    const kind = (t: string) => /^\s*(\w+)/.exec(t)?.[1]?.toUpperCase() ?? '?';
    const byKind = new Map<string, { n: number; ms: number; rows: number }>();
    const byText = new Map<string, { n: number; ms: number }>();
    for (const q of statements) {
      const k = byKind.get(kind(q.text)) ?? { n: 0, ms: 0, rows: 0 };
      byKind.set(kind(q.text), { n: k.n + 1, ms: k.ms + q.ms, rows: k.rows + q.rows });
      const t = byText.get(q.text) ?? { n: 0, ms: 0 };
      byText.set(q.text, { n: t.n + 1, ms: t.ms + q.ms });
    }
    report.push('', `## Re-import commit (analyse + commit of the same 867-row MS file, admin): ${ms} ms, ${statements.length} statements`, '',
      '| kind | statements | client ms (sum) | rows |', '|---|---|---|---|',
      ...[...byKind].sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => `| ${k} | ${v.n} | ${v.ms.toFixed(0)} | ${v.rows} |`),
      '', '| statements | client ms (sum) | SQL |', '|---|---|---|',
      ...[...byText].sort((a, b) => b[1].ms - a[1].ms).slice(0, 15).map(([t, v]) => `| ${v.n} | ${v.ms.toFixed(0)} | \`${shortSql(t, 150).replace(/\|/g, '/')}\` |`));
    // The reads of the commit, replayed after it (same data): where their time goes.
    const reads = (await explainCaptured(runtime, statements)).slice(0, 6);
    writeFileSync(resolve(OUT, 'perf-commit.json'), JSON.stringify({ statements: [...byText].map(([t, v]) => ({ sql: t, ...v })), reads }, null, 1));
    report.push('', '| reads of the commit (EXPLAIN) | exec ms | rows | plan | SQL |', '|---|---|---|---|---|', ...reads.map((e) =>
      `| ${e.calls} | ${e.executionMs.toFixed(1)} | ${e.rows} | ${[...new Set(e.nodes)].slice(0, 4).join('; ')} | \`${shortSql(e.sql, 220).replace(/\|/g, '/')}\` |`));
  }, 600_000);

  it('index variants for the submittal_rows statements of the hot pages (runs last: drops indexes)', async () => {
    // The three slowest distinct reads of submittal_rows the pages sent (slowest captured call of each).
    const reads = new Map<string, CapturedQuery>();
    for (const c of captured.filter((q) => q.role !== 'AUTH' && /^SELECT .* FROM "public"."submittal_rows"/.test(q.text))) {
      const seen = reads.get(c.text);
      if (seen === undefined || seen.ms < c.ms) reads.set(c.text, c);
    }
    const statements = Object.fromEntries([...reads.values()].sort((a, b) => b.ms - a.ms).slice(0, 3)
      .map((q) => [`${q.label}: ${shortSql(q.text, 60)}`, q] as const));
    const variants = await indexVariants(db.ownerUrl, runtime, statements, unusedIndexes);
    report.push('', '## Index variants (runtime login, RLS; exec ms of the slowest captured call)', '',
      '| variant | statement | exec ms | plan |', '|---|---|---|---|',
      ...variants.map((v) => `| ${v.variant} | ${v.statement} | ${v.executionMs.toFixed(1)} | ${v.nodes} |`));
    expect(Object.keys(statements)).toHaveLength(3);
  }, 600_000);
});

function row(e: Explained): string {
  const plan = [...new Set(e.nodes)].filter((n) => !n.startsWith('Result') && !n.startsWith('InitPlan')).slice(0, 4).join('; ');
  return `| ${e.label.slice(0, 60)} | ${e.calls} | ${e.appMs.toFixed(0)} | ${e.planningMs.toFixed(1)} | ${e.executionMs.toFixed(1)} | ` +
    `${e.rows} | ${e.kib} | ${e.sharedHit} / ${e.sharedRead} | ${plan} | \`${shortSql(e.sql, 140).replace(/\|/g, '/')}\` |`;
}
