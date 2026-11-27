import { writeFileSync } from 'node:fs';
import { Session } from 'node:inspector';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminClient, startTestApp, type TestApp, type TestClient } from '../http/test-app';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

/**
 * D52 response-time bench (not a pass/fail test): copies a source database READ-ONLY into a throw-away PostgreSQL
 * (users anonymised and demoted; sessions, login attempts and audit log left out), then times the GET endpoints each page
 * calls, median of warm requests. Skipped unless PERF_SOURCE_URL is set:
 *
 *   PERF_SOURCE_URL=postgresql://innovo:innovo@localhost:54329/innovo pnpm --filter @innovo/api exec \
 *     vitest run --config vitest.int.config.ts test/perf
 */
const SOURCE = process.env['PERF_SOURCE_URL'];
const SKIPPED_TABLES = new Set(['sessions', 'login_attempts', 'audit_log', '_prisma_migrations']);
const RUNS = Number(process.env['PERF_RUNS'] ?? 5);

async function copyDatabase(sourceUrl: string, targetUrl: string): Promise<void> {
  const source = new pg.Client({ connectionString: sourceUrl });
  const target = new pg.Client({ connectionString: targetUrl });
  await source.connect();
  await target.connect();
  try {
    await source.query('SET default_transaction_read_only = on');
    await target.query('SET session_replication_role = replica');
    const { rows } = await source.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    for (const { tablename } of rows.filter((r) => !SKIPPED_TABLES.has(r.tablename))) {
      const data = await source.query<{ r: Record<string, unknown> }>(`SELECT row_to_json(t) AS r FROM "${tablename}" t`);
      const records = data.rows.map((d, n) => (tablename === 'users' ? anonymise(d.r, n) : d.r));
      if (records.length === 0) continue;
      await target.query(`DELETE FROM "${tablename}"`);
      await target.query(
        `INSERT INTO "${tablename}" SELECT * FROM json_populate_recordset(null::"${tablename}", $1::json)`,
        [JSON.stringify(records)],
      );
    }
    await target.query('SELECT refresh_kpi_views()');
    await target.query('ANALYZE');
  } finally {
    await source.end();
    await target.end();
  }
}

function anonymise(user: Record<string, unknown>, n: number): Record<string, unknown> {
  const role = user['role'] === 'ADMIN' ? 'ENGINEER' : user['role'];
  return { ...user, email: `user${n}@innovogroup.com`, name: `User ${n}`, role };
}

async function time(client: TestClient, path: string): Promise<{ cold: number; warm: number; status: number }> {
  const once = async (): Promise<[number, number]> => {
    const start = performance.now();
    const reply = await client.get(path);
    return [performance.now() - start, reply.status];
  };
  const [cold, status] = await once();
  const warm: number[] = [];
  for (let i = 0; i < RUNS; i += 1) warm.push((await once())[0]);
  warm.sort((a, b) => a - b);
  return { cold: Math.round(cold), warm: Math.round(warm[Math.floor(warm.length / 2)] ?? 0), status };
}

/** PERF_PROFILE=<file>: CPU profile of the timed requests (open in Chrome DevTools). */
async function startProfile(): Promise<() => Promise<void>> {
  const file = process.env['PERF_PROFILE'];
  if (file === undefined) return async () => undefined;
  const session = new Session();
  session.connect();
  const post = (method: string) =>
    new Promise<unknown>((done, fail) => session.post(method, (e, r) => (e ? fail(e) : done(r))));
  await post('Profiler.enable');
  await post('Profiler.start');
  return async () => {
    const result = (await post('Profiler.stop')) as { profile: unknown };
    writeFileSync(file, JSON.stringify(result.profile));
    session.disconnect();
  };
}

/**
 * D55: what a Project select change asks the API for on each page (the project list is cached in the browser), fired
 * together as the browser does; warm median of the time until the last answer.
 */
async function switchTimes(client: TestClient, p: string, subKey: string): Promise<string[]> {
  const id = p.slice('/projects/'.length);
  const sets: Record<string, string[]> = {
    'Project dashboard': [p, `${p}/kpis?logType=SD`, `${p}/filter-options?logType=SD`],
    'Portfolio dashboard (one project)': [`/portfolio/kpis?logType=SD&projectIds=${id}`, `${p}/filter-options?logType=SD`],
    Register: [p, `${p}/submittals?logType=SD&page=1&pageSize=25`, `${p}/filter-options?logType=SD`],
    Progress: [p, `${p}/months?logType=SD`, `${p}/kpis?logType=SD`],
    Subcontractors: [`${p}/kpis?logType=SD`, `${p}/filter-options?logType=SD`],
    'Subcontractor page': [`${p}/kpis?logType=SD&subcontractor=${subKey}`],
  };
  const lines = ['| page (project switch) | requests | warm median ms (all answered) |', '|---|---|---|'];
  for (const [page, paths] of Object.entries(sets)) {
    const once = async (): Promise<number> => {
      const start = performance.now();
      await Promise.all(paths.map((path) => client.get(path)));
      return performance.now() - start;
    };
    await once();
    const warm: number[] = [];
    for (let i = 0; i < RUNS; i += 1) warm.push(await once());
    warm.sort((a, b) => a - b);
    lines.push(`| ${page} | ${paths.length} | ${Math.round(warm[Math.floor(warm.length / 2)] ?? 0)} |`);
  }
  return lines;
}

describe.skipIf(SOURCE === undefined)('D52 endpoint response times on a copy of the source database', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let client: TestClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    await copyDatabase(SOURCE ?? '', db.ownerUrl);
    testApp = await startTestApp(db.url);
    client = await adminClient(testApp, db.prisma);
  }, 600_000);

  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });

  it('times every page endpoint', async () => {
    const projects = await db.prisma.project.findMany({ select: { id: true }, where: { status: 'ACTIVE' } });
    const sizes = await db.prisma.submittalRow.groupBy({ by: ['projectId'], _count: true });
    const biggest = sizes.sort((a, b) => b._count - a._count)[0]?.projectId ?? projects[0]?.id ?? '';
    const first = await db.prisma.submittalRow.findFirst({
      where: { projectId: biggest, logType: 'SD', revisionState: 'L' },
      select: { id: true, subcontractor: true },
    });
    const p = `/projects/${biggest}`;
    const subKey = encodeURIComponent((first?.subcontractor ?? 'x').trim().toLowerCase());
    const paths = [
      '/me',
      '/projects?logType=SD',
      '/portfolio/projects?logType=SD',
      p,
      `${p}/reference-lists`,
      `${p}/kpis?logType=SD`,
      `${p}/kpis?logType=MS`,
      '/portfolio/kpis?logType=SD',
      `${p}/submittals?logType=SD&page=1&pageSize=50`,
      `${p}/submittals?logType=SD&page=1&pageSize=50&q=door`,
      '/portfolio/submittals?logType=SD&page=1&pageSize=50',
      `${p}/filter-options?logType=SD`,
      `${p}/submittals/${first?.id ?? ''}`,
      `${p}/submittals/${first?.id ?? ''}/revisions`,
      '/portfolio/subcontractors?logType=SD',
      `/portfolio/subcontractors/${subKey}?logType=SD`,
      `${p}/months?logType=SD`,
      `${p}/source-files`,
      `${p}/sync-runs`,
      `${p}/row-warnings`,
      `${p}/corrections`,
      '/files',
      '/review-rows',
      '/imports/attention',
      '/issues',
      '/lessons',
      '/users',
    ];
    const results: string[] = ['| endpoint | status | cold ms | warm median ms |', '|---|---|---|---|'];
    const only = process.env['PERF_ONLY']?.split(',');
    const profile = await startProfile();
    for (const path of paths.filter((x) => only === undefined || only.some((o) => x.includes(o)))) {
      const t = await time(client, path);
      results.push(`| GET ${path.replace(biggest, ':id')} | ${t.status} | ${t.cold} | ${t.warm} |`);
    }
    await profile();
    results.push('', ...(await switchTimes(client, p, subKey)));
    writeFileSync(process.env['PERF_OUT'] ?? 'perf-results.md', `${results.join('\n')}\n`);
    expect(results.length).toBeGreaterThan(2);
  }, 600_000);
});
