import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LogType } from '@innovo/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GetPortfolioKpis } from '../../src/modules/reporting/application/get-kpis';
import { GetSubcontractorDirectory } from '../../src/modules/reporting/application/subcontractors';
import { REGISTER_INDEX_STORE, type RegisterIndexStore } from '../../src/modules/submittals/application/register-index.port';
import { RegisterIndexer, kpiDigestOfLog } from '../../src/modules/submittals/application/register-indexer';
import { RowViewLoader } from '../../src/modules/submittals/application/row-view-loader';
import { actorContext } from '../../src/platform/actor-context';
import { loadVolume, volumeFacts } from '../dbtests/volume';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { startHarness, type Harness } from '../submittals/support';

/**
 * ADR-0030 "Budgets" (the lead schedules the run; skipped otherwise). On the volume data set (default 100 projects x
 * 3 logs x 5,000 rows):
 * - the indexer pass with the digest adds at most 0.2 s per 5,000-row log (`digestOf` timed on its own);
 * - a stored digest is under 150 KB;
 * - unfiltered GET /portfolio/kpis and the subcontractor directory answer in 300 ms (median of warm calls); the heap
 *   growth of one call is reported (under 30 MB is the target; exact only with --expose-gc).
 *
 *   KPI_BUDGET=1 [KPI_PROJECTS=100] [KPI_ROWS_PER_LOG=5000] pnpm --filter @innovo/api exec vitest run \
 *     --config vitest.int.config.ts test/perf/kpi-digest.budget.int.test.ts
 */
const ENABLED = process.env['KPI_BUDGET'] === '1';
const PROJECTS = Number(process.env['KPI_PROJECTS'] ?? 100);
const ROWS_PER_LOG = Number(process.env['KPI_ROWS_PER_LOG'] ?? 5_000);
const RUNS = 5;
/** Next to the D63 report of perf-explain (not in git). */
const OUT = resolve(import.meta.dirname, '../../../../var/dbt');

const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const ms = (started: number): number => Math.round(performance.now() - started);
const gc = (): void => (globalThis as { gc?: () => void }).gc?.();

describe.skipIf(!ENABLED)('ADR-0030 budgets: KPI digest per log', () => {
  let db: TestDatabase;
  let h: Harness;
  let adminId = '';
  let projectIds: string[] = [];
  const report: string[] = [];

  beforeAll(async () => {
    db = await startTestDatabase();
    h = await startHarness(db.url, db.prisma);
    adminId = (await db.prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } })).id;
    const volume = await loadVolume(db.ownerUrl, { projects: PROJECTS, rowsPerLog: ROWS_PER_LOG, authorId: adminId });
    projectIds = (await db.prisma.project.findMany({ where: { status: 'ACTIVE' }, select: { id: true } })).map((p) => p.id);
    report.push(`Data set: ${JSON.stringify(await volumeFacts(db.ownerUrl))}; loaded in ${volume.seconds} s.`, '');
  }, 3_600_000);
  afterAll(async () => {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(resolve(OUT, 'kpi-digest-budget.md'), `${report.join('\n')}\n`);
    await h?.close();
    await db?.stop();
  });

  it('builds every log with its digest; the digest adds at most 0.2 s per log and is under 150 KB', async () => {
    const store = h.app.get<RegisterIndexStore>(REGISTER_INDEX_STORE);
    const indexer = h.app.get(RegisterIndexer, { strict: false });
    const loader = h.app.get(RowViewLoader, { strict: false });
    const logs = await actorContext.runAsSystem(() => store.stampsOf(null, null));
    const [builds, loads, digests] = [[] as number[], [] as number[], [] as number[]];
    for (const { projectId, logType } of logs) {
      let started = performance.now();
      await actorContext.runAsSystem(() => indexer.rebuild(projectId, logType));
      builds.push(ms(started));
      started = performance.now();
      const log = await actorContext.runAsSystem(() => loader.freshLog(projectId, logType));
      loads.push(ms(started));
      started = performance.now();
      kpiDigestOfLog(logType, log.views.filter((v) => v.stored.data.logType === logType));
      digests.push(ms(started));
    }
    const sizes = await digestSizes(store, ['SD', 'MS', 'AB']);
    report.push('## Indexer', '', `Logs: ${logs.length}. Build per log (index + digest): median ${median(builds)} ms, max ${Math.max(...builds)} ms.`);
    report.push(`Load (rows + corrections read and evaluated, part of the build): median ${median(loads)} ms, max ${Math.max(...loads)} ms.`);
    report.push(`Digest alone (digestOfEvaluated over the evaluated rows): median ${median(digests)} ms, max ${Math.max(...digests)} ms.`);
    report.push('The index write (rows, hashes, upsert, stamp) is about build - load - digest.');
    report.push(`Stored digest: median ${median(sizes)} bytes, max ${Math.max(...sizes)} bytes.`, '');
    expect(Math.max(...digests)).toBeLessThanOrEqual(200);
    expect(Math.max(...sizes)).toBeLessThan(150 * 1024);
  }, 3_600_000);

  it('answers unfiltered portfolio KPIs and the subcontractor directory in 300 ms', async () => {
    const kpis = h.app.get(GetPortfolioKpis, { strict: false });
    const directory = h.app.get(GetSubcontractorDirectory, { strict: false });
    const calls: Record<string, () => Promise<unknown>> = {
      'portfolio KPIs': () => kpis.execute({ visibleProjectIds: projectIds, filters: { logType: 'SD' } }),
      'subcontractor directory': () => directory.execute({ visibleProjectIds: projectIds, query: { logType: 'SD' } }),
    };
    report.push('## Endpoints (use cases as the admin, warm)', '', '| call | median ms | heap growth MB |', '|---|---|---|');
    for (const [name, call] of Object.entries(calls)) {
      const { times, heap } = await timed(adminId, call);
      report.push(`| ${name} | ${median(times)} | ${heap} |`);
      expect(median(times), name).toBeLessThanOrEqual(300);
    }
  }, 600_000);
});

async function digestSizes(store: RegisterIndexStore, logTypes: readonly LogType[]): Promise<number[]> {
  const ids = (await actorContext.runAsSystem(() => store.stampsOf(null, null))).map((s) => s.projectId);
  const sizes: number[] = [];
  for (const logType of logTypes) {
    const stored = await actorContext.runAsSystem(() => store.kpiDigestsOf([...new Set(ids)], logType));
    sizes.push(...stored.map((s) => Buffer.byteLength(JSON.stringify(s.digest))));
  }
  return sizes;
}

/** One warm-up call, then RUNS timed calls; the heap growth of the last one. */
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
    heap = Math.round(((process.memoryUsage().heapUsed - before) / 1024 / 1024) * 10) / 10;
  }
  return { times, heap };
}
