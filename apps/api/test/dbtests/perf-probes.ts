import pg from 'pg';
import { explainAs, walk } from './explain';
import type { CapturedQuery } from './sql-capture';
import { withClient } from './world';

/** Measurements of perf-explain.int.test.ts beyond single statements (D63): index usage, index write cost, KPI SQL. */

export interface IndexUsage {
  readonly index: string;
  readonly scans: number;
  readonly size: string;
  readonly unique: boolean;
}

/**
 * Scans per index of submittal_rows since `pg_stat_reset()`. Statistics of other backends reach the shared counters at
 * their next transaction end or after the 10 s idle flush, so this waits for the flush first.
 */
export async function indexUsage(superUrl: string): Promise<IndexUsage[]> {
  await new Promise((done) => setTimeout(done, 11_000));
  return withClient(superUrl, async (c) => {
    const { rows } = await c.query<IndexUsage>(`
      SELECT s.indexrelname AS index, s.idx_scan::int AS scans, pg_size_pretty(pg_relation_size(s.indexrelid)) AS size,
             i.indisunique AS unique
      FROM pg_stat_user_indexes s JOIN pg_index i ON i.indexrelid = s.indexrelid
      WHERE s.relname = 'submittal_rows' AND NOT i.indisprimary ORDER BY s.idx_scan DESC, s.indexrelname`);
    return rows;
  });
}

interface Cost {
  readonly ms: number;
  readonly wal: string;
}

/** One rewrite of every row of a project (as a sync that changed every row), in a transaction that is rolled back. */
async function rewrite(c: pg.Client, projectId: string, drop: readonly string[]): Promise<Cost & { rows: number }> {
  await c.query('BEGIN');
  try {
    for (const index of drop) await c.query(`DROP INDEX ${pg.escapeIdentifier(index)}`);
    const { rows: [before] } = await c.query<{ lsn: string }>('SELECT pg_current_wal_insert_lsn()::text AS lsn');
    const started = performance.now();
    const result = await c.query(`UPDATE submittal_rows SET remarks = coalesce(remarks, '') || ' ', updated_at = now()
      WHERE project_id = $1::uuid`, [projectId]);
    const ms = Math.round(performance.now() - started);
    const { rows: [wal] } = await c.query<{ wal: string }>(
      'SELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_insert_lsn(), $1::pg_lsn)) AS wal', [before?.lsn]);
    return { ms, wal: wal?.wal ?? '?', rows: result.rowCount ?? 0 };
  } finally {
    await c.query('ROLLBACK');
    await c.query('VACUUM submittal_rows');
  }
}

/** The same rewrite with every index, then without `unused` (dropped inside the rolled-back transaction). */
export async function indexWriteCost(superUrl: string, projectId: string, unused: readonly string[]): Promise<{
  rows: number; withAll: Cost; without: Cost;
}> {
  return withClient(superUrl, async (c) => {
    await rewrite(c, projectId, []);
    const withAll = await rewrite(c, projectId, []);
    const without = await rewrite(c, projectId, unused);
    return { rows: withAll.rows, withAll, without };
  });
}

/** The counts GET /portfolio/kpis needs, read from the KPI read model (v_kpi_latest) as the caller of `sample`. */
export async function portfolioKpisAlternative(runtime: pg.Client, sample: CapturedQuery | null): Promise<{
  rows: number; executionMs: number; nodes: string[];
}> {
  const actor = { userId: sample?.userId ?? '', role: sample?.role ?? '' };
  const { root, executionMs } = await explainAs(runtime, {
    ...actor,
    text: `SELECT project_id, discipline, group_name, subcontractor, status, kpi_category, rows, overdue_rows, awaiting_return_rows
           FROM v_kpi_latest WHERE log_type = $1::"LogType"`,
    values: ['SD'],
  });
  const nodes: string[] = [];
  walk(root, (n) => nodes.push(`${n['Node Type']}${n['Relation Name'] === undefined ? '' : ` ${n['Relation Name']}`}`));
  return { rows: root['Actual Rows'] ?? 0, executionMs, nodes };
}

/** Proposed index (report): the live rows of one log in the register's order; also covers "which logs have rows". */
export const LIVE_INDEX = `CREATE INDEX dbt_live_ref_idx ON submittal_rows (project_id, log_type, submittal_ref, rev, id)
  WHERE removed_at IS NULL AND retired_at IS NULL`;

export interface Variant {
  readonly variant: string;
  readonly statement: string;
  readonly executionMs: number;
  readonly nodes: string;
}

const NO_PARALLEL = ['SET LOCAL max_parallel_workers_per_gather = 0'];

/**
 * The given statements EXPLAINed (runtime login, RLS) under index variants: today; today without parallel workers
 * (worker start-up costs ~300 ms on Windows, little on Linux); with LIVE_INDEX; with LIVE_INDEX and the unused indexes
 * dropped. Changes the throw-away test database for good: run it last.
 */
export async function indexVariants(superUrl: string, runtime: pg.Client, statements: Readonly<Record<string, CapturedQuery>>,
  unused: readonly string[]): Promise<Variant[]> {
  const out: Variant[] = [];
  const measure = async (variant: string, setup: readonly string[] = []) => {
    for (const [statement, q] of Object.entries(statements)) {
      const { root, executionMs } = await explainAs(runtime, q, setup);
      const nodes: string[] = [];
      walk(root, (n) => { if (!['Result'].includes(n['Node Type'])) nodes.push(`${n['Node Type']}${n['Index Name'] === undefined ? '' : ` (${n['Index Name']})`}`); });
      out.push({ variant, statement, executionMs, nodes: [...new Set(nodes)].join(' > ') });
    }
  };
  await measure('today');
  await measure('today, no parallel workers', NO_PARALLEL);
  await withClient(superUrl, async (c) => { await c.query(LIVE_INDEX); await c.query('ANALYZE submittal_rows'); });
  await measure('+ live index', NO_PARALLEL);
  await withClient(superUrl, async (c) => {
    for (const index of unused) await c.query(`DROP INDEX ${pg.escapeIdentifier(index)}`);
  });
  await measure(`+ live index, ${unused.length} unused dropped`, NO_PARALLEL);
  return out;
}
