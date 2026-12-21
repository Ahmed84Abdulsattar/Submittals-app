import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PortfolioSubmittalQuery } from '@innovo/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerQueryOf } from '../../src/modules/submittals/domain/register-query';
import { criteriaOf } from '../../src/modules/submittals/application/criteria';
import { GetFilterOptions, ListPortfolioSubmittals } from '../../src/modules/submittals/application/portfolio-queries';
import {
  REGISTER_INDEX_READER,
  REGISTER_INDEX_STORE,
  type RegisterIndexReader,
  type RegisterIndexStore,
} from '../../src/modules/submittals/application/register-index.port';
import { RegisterIndexer } from '../../src/modules/submittals/application/register-indexer';
import { RegisterPages } from '../../src/modules/submittals/application/register-pages';
import { actorContext } from '../../src/platform/actor-context';
import { explainCaptured, shortSql, type Explained } from '../dbtests/explain';
import { SqlCapture } from '../dbtests/sql-capture';
import { loadVolume, volumeFacts } from '../dbtests/volume';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { startHarness, type Harness } from '../submittals/support';

/**
 * ADR-0029 "Budgets" and WP-D3 (the lead schedules the run; skipped otherwise). On the volume data set (default 100
 * projects x 3 logs x 5,000 rows), every log is built through the real indexer, then each register read is timed as the
 * admin over all projects (median of warm calls) and its register statements are replayed with EXPLAIN (ANALYZE,
 * BUFFERS) on the runtime login (row-level security on). Budgets in the database: page 1 300 ms, with `q`, another filter or
 * another sort 800 ms (they read the rows of the scope once), filter options 50 ms; every log rebuilt under 5 minutes. Report: var/dbt/register-budget.md (+ the plans as JSON).
 *
 *   REGISTER_BUDGET=1 [REGISTER_PROJECTS=100] [REGISTER_ROWS_PER_LOG=5000] [REGISTER_RUNS=7] \
 *     pnpm --filter @innovo/api exec vitest run --config vitest.int.config.ts test/perf/register.budget.int.test.ts
 */
const ENABLED = process.env['REGISTER_BUDGET'] === '1';
const PROJECTS = Number(process.env['REGISTER_PROJECTS'] ?? 100);
const ROWS_PER_LOG = Number(process.env['REGISTER_ROWS_PER_LOG'] ?? 5_000);
const RUNS = Number(process.env['REGISTER_RUNS'] ?? 7);
/** Next to the D63 report of perf-explain (not in git). */
const OUT = resolve(import.meta.dirname, '../../../../var/dbt');
const PAGE = { logType: 'SD', page: 1, pageSize: 50 } as const;

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const ms = (started: number): number => Math.round(performance.now() - started);
const mb = (bytes: number): number => Math.round((bytes / 1024 / 1024) * 10) / 10;
const gc = (): void => (globalThis as { gc?: () => void }).gc?.();

interface Scenario {
  readonly label: string;
  readonly call: () => Promise<unknown>;
  /** Budget of the slowest register statement in the database (ms); null = reported only. */
  readonly dbBudget: number | null;
}

describe.skipIf(!ENABLED)('ADR-0029 budgets: the register paged in SQL', () => {
  let db: TestDatabase;
  let h: Harness;
  let adminId = '';
  let projectIds: string[] = [];
  const report: string[] = [];
  const plans: Record<string, unknown> = {};

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    adminId = (await db.prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } })).id;
    const volume = await loadVolume(db.ownerUrl, { projects: PROJECTS, rowsPerLog: ROWS_PER_LOG, authorId: adminId });
    projectIds = (await db.prisma.project.findMany({ where: { status: 'ACTIVE' }, orderBy: { code: 'asc' }, select: { id: true } }))
      .map((p) => p.id);
    report.push('# ADR-0029 register budgets', '', `Data set: ${JSON.stringify(await volumeFacts(db.ownerUrl))}; loaded in ${volume.seconds} s.`);
    report.push(`Server: ${db.kind}. Calls as the admin over ${projectIds.length} projects, log type SD; median of ${RUNS} warm calls.`, '');
  }, 3_600_000);
  afterAll(async () => {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(resolve(OUT, 'register-budget.md'), `${report.join('\n')}\n`);
    writeFileSync(resolve(OUT, 'register-budget-plans.json'), JSON.stringify(plans, null, 2));
    await h?.close();
    await db?.stop();
  });

  it('builds every log through the real indexer in under 5 minutes; reports the index size', async () => {
    const store = h.app.get<RegisterIndexStore>(REGISTER_INDEX_STORE);
    const indexer = h.app.get(RegisterIndexer, { strict: false });
    const logs = await actorContext.runAsSystem(() => store.stampsOf(null, null));
    const builds: number[] = [];
    const started = performance.now();
    for (const { projectId, logType } of logs) {
      const one = performance.now();
      await actorContext.runAsSystem(() => indexer.rebuild(projectId, logType));
      builds.push(ms(one));
    }
    const total = Math.round((performance.now() - started) / 100) / 10;
    const again: number[] = [];
    for (const { projectId, logType } of logs.slice(0, 10)) {
      const one = performance.now();
      await actorContext.runAsSystem(() => indexer.rebuild(projectId, logType));
      again.push(ms(one));
    }
    await db.prisma.$executeRawUnsafe('VACUUM ANALYZE register_rows, register_logs');
    report.push('## Rebuild (every log, one at a time, as SYSTEM)', '');
    report.push(`Logs: ${logs.length}. Total ${total} s (budget 300 s, the day change). Per log: median ${median(builds)} ms, max ${Math.max(...builds)} ms.`);
    report.push(`Rebuild of an unchanged log (no row written): median ${median(again)} ms, max ${Math.max(...again)} ms.`, '');
    report.push(...(await sizes(db)), '');
    expect(total).toBeLessThanOrEqual(300);
  }, 3_600_000);

  it('answers the register reads within the database budgets of ADR-0029', async () => {
    const scenarios = await scenariosOf(h, projectIds);
    const runtime = new pg.Client({ connectionString: db.url });
    await runtime.connect();
    report.push('## Reads (use case end to end; register statements replayed with EXPLAIN ANALYZE)', '');
    report.push('| read | median ms | heap MB | statement | db ms | plan ms | rows | plan |', '|---|---|---|---|---|---|---|---|');
    const misses: string[] = [];
    try {
      for (const s of scenarios) {
        const { times, heap } = await timed(adminId, s.call);
        const explained = await explainedOf(runtime, adminId, s);
        plans[s.label] = explained.map((e) => ({ sql: e.sql, executionMs: e.executionMs, plan: e.plan }));
        for (const e of explained) {
          report.push(`| ${s.label} | ${median(times)} | ${heap} | \`${shortSql(e.sql, 90)}\` | ${e.executionMs.toFixed(1)} | ${e.planningMs.toFixed(1)} | ${e.rows} | ${e.nodes.slice(0, 6).join(' > ')} |`);
        }
        const slowest = Math.max(0, ...explained.map((e) => e.executionMs));
        if (s.dbBudget !== null && slowest > s.dbBudget) misses.push(`${s.label}: ${slowest.toFixed(1)} ms > ${s.dbBudget} ms`);
      }
    } finally {
      await runtime.end();
    }
    report.push('', `Two concurrent page-1 calls: heap growth ${await concurrentHeap(adminId, scenarios[0])} MB (target under 50 MB; exact only with --expose-gc).`);
    report.push('', misses.length === 0 ? 'All database budgets met.' : `Budgets missed: ${misses.join('; ')}.`);
    expect(misses).toEqual([]);
  }, 3_600_000);
});

/** The reads of the ADR's budgets, with filter values taken from the data (the first discipline offered, a real Ref.). */
async function scenariosOf(h: Harness, projectIds: readonly string[]): Promise<Scenario[]> {
  const list = h.app.get(ListPortfolioSubmittals, { strict: false });
  const options = h.app.get(GetFilterOptions, { strict: false });
  const pages = h.app.get(RegisterPages, { strict: false });
  const reader = h.app.get<RegisterIndexReader>(REGISTER_INDEX_READER);
  const offered = await actorContext.runAsSystem(() => options.acrossProjects(projectIds, 'SD'));
  const ref = await h.prisma.submittalRow.findFirstOrThrow({ where: { logType: 'SD', revisionState: 'L' }, orderBy: { submittalRef: 'desc' } });
  const page = (query: Partial<PortfolioSubmittalQuery>) => () => list.execute(projectIds, { ...PAGE, ...query });
  const exportIds = async (): Promise<string[]> => {
    const ready = await pages.ready(projectIds, 'SD');
    return reader.allIds({ projectIds: ready.ids, logType: 'SD' }, registerQueryOf(criteriaOf({ logType: 'SD' }), undefined));
  };
  return [
    { label: 'page 1, no filter', call: page({}), dbBudget: 300 },
    { label: 'page 1, status UR + one discipline', call: page({ status: ['UR'], discipline: offered.disciplines.slice(0, 1) }), dbBudget: 800 },
    { label: 'page 1, sorted by subcontractor desc', call: page({ sort: { field: 'subcontractor', direction: 'desc' } }), dbBudget: 800 },
    { label: 'page 1, q = common word "door"', call: page({ q: 'Door' }), dbBudget: 800 },
    { label: `page 1, q = one Ref. (${ref.submittalRef})`, call: page({ q: ref.submittalRef }), dbBudget: 800 },
    { label: 'page 100, no filter', call: page({ page: 100 }), dbBudget: null },
    { label: 'filter options', call: () => options.acrossProjects(projectIds, 'SD'), dbBudget: 50 },
    { label: 'export ids, no filter', call: exportIds, dbBudget: null },
  ];
}

/** One warm-up call, then RUNS timed calls as the admin; the heap growth of the last one. */
async function timed(userId: string, call: () => Promise<unknown>): Promise<{ times: number[]; heap: number }> {
  const as = (): Promise<unknown> => actorContext.runAs({ kind: 'user', userId, role: 'ADMIN' }, call);
  await as();
  const times: number[] = [];
  let heap = 0;
  for (let run = 0; run < RUNS; run++) {
    gc();
    const before = process.memoryUsage().heapUsed;
    const started = performance.now();
    await as();
    times.push(ms(started));
    heap = mb(process.memoryUsage().heapUsed - before);
  }
  return { times, heap };
}

/** The statements of one call that read the register index, each replayed with EXPLAIN (ANALYZE, BUFFERS). */
async function explainedOf(runtime: pg.Client, userId: string, s: Scenario): Promise<Explained[]> {
  const capture = new SqlCapture();
  capture.start();
  let captured: ReturnType<SqlCapture['stop']>;
  try {
    capture.during(s.label);
    await actorContext.runAs({ kind: 'user', userId, role: 'ADMIN' }, s.call);
  } finally {
    captured = capture.stop();
  }
  // Replayed after the capture is closed, so the EXPLAIN statements are not recorded themselves.
  return explainCaptured(runtime, captured.filter((q) => /register_(rows|logs)/.test(q.text)));
}

async function concurrentHeap(userId: string, s: Scenario | undefined): Promise<number> {
  if (s === undefined) return 0;
  const as = (): Promise<unknown> => actorContext.runAs({ kind: 'user', userId, role: 'ADMIN' }, s.call);
  gc();
  const before = process.memoryUsage().heapUsed;
  await Promise.all([as(), as()]);
  return mb(process.memoryUsage().heapUsed - before);
}

async function sizes(db: TestDatabase): Promise<string[]> {
  const [row] = await db.prisma.$queryRawUnsafe<{ rows: number; heap: bigint; indexes: bigint; order: bigint; visible: number; toast: bigint; logs: bigint; source: bigint }[]>(`
    SELECT (SELECT count(*) FROM register_rows)::int AS rows, pg_relation_size('register_rows') AS heap,
           pg_indexes_size('register_rows') AS indexes, pg_relation_size('register_rows_live_latest_order_idx') AS "order",
           (SELECT round(100.0 * relallvisible / greatest(relpages, 1))::int FROM pg_class WHERE oid = 'register_rows'::regclass) AS visible,
           pg_total_relation_size('register_rows') - pg_relation_size('register_rows') - pg_indexes_size('register_rows') AS toast,
           pg_total_relation_size('register_logs') AS logs, pg_total_relation_size('submittal_rows') AS source`);
  if (row === undefined) return [];
  return [
    '| register_rows | heap MB | indexes MB | of which live latest order MB | all-visible pages % | toast + fsm MB | register_logs MB | submittal_rows total MB |',
    '|---|---|---|---|---|---|---|---|',
    `| ${row.rows} rows | ${mb(Number(row.heap))} | ${mb(Number(row.indexes))} | ${mb(Number(row.order))} | ${row.visible} | ${mb(Number(row.toast))} | ${mb(Number(row.logs))} | ${mb(Number(row.source))} |`,
  ];
}
