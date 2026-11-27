import type pg from 'pg';
import type { CapturedQuery } from './sql-capture';

/**
 * EXPLAIN (ANALYZE, BUFFERS) of captured app statements, replayed with their own parameters and session settings on the
 * runtime login (row-level security applies, as in production), in a transaction that is rolled back. D63 performance.
 */
export interface PlanNode {
  readonly 'Node Type': string;
  readonly 'Relation Name'?: string;
  readonly 'Index Name'?: string;
  readonly 'Actual Rows'?: number;
  readonly 'Actual Loops'?: number;
  readonly 'Plan Width'?: number;
  readonly 'Shared Hit Blocks'?: number;
  readonly 'Shared Read Blocks'?: number;
  readonly 'Sort Method'?: string;
  readonly Plans?: readonly PlanNode[];
}

export interface Explained {
  readonly label: string;
  readonly sql: string;
  readonly calls: number;
  readonly appMs: number;
  readonly planningMs: number;
  readonly executionMs: number;
  readonly rows: number;
  /** Rows x width of the top node: what travels to the app. */
  readonly kib: number;
  readonly sharedHit: number;
  readonly sharedRead: number;
  /** Node summary: Index Scan on x (idx), Seq Scan on y, Sort (quicksort) ... */
  readonly nodes: readonly string[];
  readonly plan: unknown;
}

const nodeName = (n: PlanNode): string => {
  const on = n['Relation Name'] === undefined ? '' : ` on ${n['Relation Name']}`;
  const index = n['Index Name'] === undefined ? '' : ` (${n['Index Name']})`;
  const sort = n['Sort Method'] === undefined ? '' : ` (${n['Sort Method']})`;
  return `${n['Node Type']}${on}${index}${sort}`;
};

export function walk(node: PlanNode, visit: (n: PlanNode) => void): void {
  visit(node);
  for (const child of node.Plans ?? []) walk(child, visit);
}

/** Runs `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` of one statement as its captured actor. */
export async function explainAs(client: pg.Client, q: Pick<CapturedQuery, 'text' | 'values' | 'userId' | 'role'>, setup: readonly string[] = []): Promise<{
  root: PlanNode; planningMs: number; executionMs: number; json: unknown;
}> {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('app.user_id', $1, true), set_config('app.user_role', $2, true)`, [q.userId, q.role]);
    for (const statement of setup) await client.query(statement);
    const { rows } = await client.query<{ 'QUERY PLAN': [{ Plan: PlanNode; 'Planning Time': number; 'Execution Time': number }] }>(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.text}`, [...q.values]);
    const out = rows[0]?.['QUERY PLAN'][0];
    if (out === undefined) throw new TypeError('EXPLAIN returned no plan');
    return { root: out.Plan, planningMs: out['Planning Time'], executionMs: out['Execution Time'], json: out };
  } finally {
    await client.query('ROLLBACK');
  }
}

/** Distinct statements (by text), each replayed once with the parameters of its slowest capture. */
export async function explainCaptured(client: pg.Client, captured: readonly CapturedQuery[]): Promise<Explained[]> {
  const byText = new Map<string, CapturedQuery[]>();
  for (const q of captured.filter((c) => /^\s*(SELECT|WITH)\b/i.test(c.text))) {
    byText.set(q.text, [...(byText.get(q.text) ?? []), q]);
  }
  const out: Explained[] = [];
  for (const [text, calls] of byText) {
    const slowest = [...calls].sort((a, b) => b.ms - a.ms)[0];
    if (slowest === undefined) continue;
    const { root, planningMs, executionMs, json } = await explainAs(client, slowest);
    const nodes: string[] = [];
    walk(root, (n) => nodes.push(nodeName(n)));
    const hit = root['Shared Hit Blocks'] ?? 0;
    const read = root['Shared Read Blocks'] ?? 0;
    const rows = (root['Actual Rows'] ?? 0) * (root['Actual Loops'] ?? 1);
    out.push({
      label: [...new Set(calls.map((c) => c.label))].join(', '), sql: text, calls: calls.length,
      appMs: calls.reduce((s, c) => s + c.ms, 0), planningMs, executionMs, rows,
      kib: Math.round((rows * (root['Plan Width'] ?? 0)) / 1024), sharedHit: hit, sharedRead: read, nodes, plan: json,
    });
  }
  return out.sort((a, b) => b.appMs - a.appMs);
}

/** Sequential scans of a table in a plan (a hot query should reach submittal_rows through an index). */
export const seqScansOf = (e: Explained, table: string): number => e.nodes.filter((n) => n.startsWith(`Seq Scan on ${table}`)).length;

/** The SQL shortened for a table cell: whitespace collapsed, quoted identifiers unquoted, cut at `max` characters. */
export const shortSql = (sql: string, max = 160): string => {
  const flat = sql.replace(/\s+/g, ' ').replace(/"public"\./g, '').replace(/"(\w+)"/g, '$1');
  return flat.length > max ? `${flat.slice(0, max)}...` : flat;
};
