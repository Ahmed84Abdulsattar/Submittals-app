import { Prisma, type LogType, type RevisionState } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * The register filtered, sorted, counted and paged over the register index (ADR-0029 section 4). Every parameter is
 * made by `registerQueryOf` in the submittals domain with the same key functions the in-memory predicate uses, so the
 * SQL only compares stored values. Lists: empty = no filter; null / false = no filter.
 */
export interface RegisterFilterParams {
  /** The visible projects asked for (row-level security is the second wall). [] = nothing. */
  readonly projectIds: readonly string[];
  readonly logTypes: readonly LogType[];
  readonly includeRemoved: boolean;
  readonly includeRetired: boolean;
  /** Always applied: [] matches nothing (the domain sends ['L'] when none is asked for). */
  readonly revisionStates: readonly RevisionState[];
  readonly statuses: readonly string[];
  readonly disciplineKeys: readonly string[];
  readonly groupKeys: readonly string[];
  readonly categoryKeys: readonly string[];
  /** Matches a row whose subcontractor keys share one of these. */
  readonly subcontractorKeys: readonly string[];
  readonly location1Keys: readonly string[];
  readonly location2Keys: readonly string[];
  readonly location3Keys: readonly string[];
  /** Inclusive 'YYYY-MM-DD' bounds on the range date. */
  readonly from: string | null;
  readonly to: string | null;
  /** Null: no overdue filter; else overdue age from `overdueFrom` to `overdueTo` (null = no upper bound). */
  readonly overdueFrom: number | null;
  readonly overdueTo: number | null;
  readonly lateVsPlan: boolean;
  readonly rejectedTwice: boolean;
  readonly lookAhead: string | null;
  /** Already trimmed and lower-cased in TypeScript; null = no text filter. */
  readonly q: string | null;
}

export type RegisterSortField =
  | 'submittalRef' | 'rev' | 'logType' | 'discipline' | 'category' | 'group' | 'subcontractor' | 'status'
  | 'plannedSubmissionDate' | 'dateSubmitted' | 'dateReturned' | 'dueDate' | 'daysUnderReview' | 'overdueDays'
  | 'submissionDelayDays';

export interface RegisterSortParams {
  readonly field: RegisterSortField;
  readonly direction: 'asc' | 'desc';
}

/**
 * The fixed map of sort fields to columns: never the request text in SQL. `key`: what is ordered; text columns are sort
 * keys made in packages/domain and compared in code point order, COLLATE "C" (R1), whatever the database's default
 * collation. `column`: the stored column the key reads (selected into the matched set when the count needs a scan).
 */
interface SortColumn {
  readonly column: Prisma.Sql | null;
  readonly key: Prisma.Sql;
}
const textKey = (column: Prisma.Sql): SortColumn => ({ column, key: Prisma.sql`${column} COLLATE "C"` });
const plain = (column: Prisma.Sql): SortColumn => ({ column, key: column });
const SORT_COLUMNS: Readonly<Record<RegisterSortField, SortColumn>> = {
  // Ref. and Rev. are selected anyway (the tie-breaks).
  submittalRef: { column: null, key: Prisma.sql`submittal_ref_sort COLLATE "C"` },
  rev: { column: null, key: Prisma.sql`rev` },
  logType: textKey(Prisma.sql`log_type`),
  discipline: textKey(Prisma.sql`discipline_sort`),
  category: textKey(Prisma.sql`category_sort`),
  group: textKey(Prisma.sql`group_sort`),
  subcontractor: textKey(Prisma.sql`subcontractor_sort`),
  status: textKey(Prisma.sql`status_sort`),
  plannedSubmissionDate: plain(Prisma.sql`planned_submission_date`),
  dateSubmitted: plain(Prisma.sql`date_submitted`),
  dateReturned: plain(Prisma.sql`date_returned`),
  dueDate: plain(Prisma.sql`due_date`),
  daysUnderReview: plain(Prisma.sql`days_under_review`),
  overdueDays: plain(Prisma.sql`overdue_days`),
  submissionDelayDays: plain(Prisma.sql`submission_delay_days`),
};

/** Programming error: a sort field outside the fixed map (the contract and the domain allow none). */
export class UnknownRegisterSortError extends RangeError {
  constructor(field: string) {
    super(`unknown register sort field: ${field}`);
    this.name = 'UnknownRegisterSortError';
  }
}

function sortColumnOf(sort: RegisterSortParams): SortColumn {
  const column = Object.hasOwn(SORT_COLUMNS, sort.field) ? SORT_COLUMNS[sort.field] : undefined;
  if (column === undefined) throw new UnknownRegisterSortError(String(sort.field));
  return column;
}

/**
 * `sortViews`: the field (empty last in both directions), then Ref., Rev. and id, always ascending (the Ref. tie-break
 * is left out when the field is the Ref.: equal keys would tie again). The names are input columns: no statement selects
 * an output column called `id`, `rev` or like a sort column (an ORDER BY name binds to the output column first).
 */
function orderBy(sort: RegisterSortParams): Prisma.Sql {
  const direction = sort.direction === 'desc' ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const first = Prisma.sql`${sortColumnOf(sort).key} ${direction} NULLS LAST`;
  const ref = sort.field === 'submittalRef' ? Prisma.empty : Prisma.sql`, submittal_ref_sort COLLATE "C" ASC NULLS LAST`;
  return Prisma.sql`ORDER BY ${first}${ref}, rev ASC, id ASC`;
}

/**
 * `column` is one of `values`. One value is written as `=`, so that the planner can use an index's order for it (an
 * `= ANY` is no equality for ordering in PostgreSQL 16); the result is the same.
 */
function isOneOf(column: Prisma.Sql, values: readonly string[], type: Prisma.Sql): Prisma.Sql {
  const [only] = values;
  return values.length === 1 && only !== undefined
    ? Prisma.sql`${column} = ${only}::${type}`
    : Prisma.sql`${column} = ANY(${[...values]}::${type}[])`;
}

const anyOf = (column: Prisma.Sql, values: readonly string[], type: Prisma.Sql): Prisma.Sql[] =>
  values.length === 0 ? [] : [isOneOf(column, values, type)];

function dimensions(f: RegisterFilterParams): Prisma.Sql[] {
  const text = Prisma.sql`text`;
  return [
    // register_rows.log_type is TEXT (equality on text is LEAKPROOF, so an index condition under row-level security).
    ...anyOf(Prisma.sql`log_type`, f.logTypes, Prisma.sql`text`),
    isOneOf(Prisma.sql`revision_state`, f.revisionStates, Prisma.sql`"RevisionState"`),
    ...anyOf(Prisma.sql`status`, f.statuses, text),
    ...anyOf(Prisma.sql`discipline_key`, f.disciplineKeys, text),
    ...anyOf(Prisma.sql`group_key`, f.groupKeys, text),
    ...anyOf(Prisma.sql`category_key`, f.categoryKeys, text),
    ...(f.subcontractorKeys.length === 0 ? [] : [Prisma.sql`subcontractor_keys && ${[...f.subcontractorKeys]}::text[]`]),
    ...anyOf(Prisma.sql`location1_key`, f.location1Keys, text),
    ...anyOf(Prisma.sql`location2_key`, f.location2Keys, text),
    ...anyOf(Prisma.sql`location3_key`, f.location3Keys, text),
  ];
}

function flags(f: RegisterFilterParams): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [];
  if (!f.includeRemoved) conditions.push(Prisma.sql`NOT removed`);
  if (!f.includeRetired) conditions.push(Prisma.sql`NOT retired`);
  if (f.from !== null) conditions.push(Prisma.sql`range_date >= ${f.from}::date`);
  if (f.to !== null) conditions.push(Prisma.sql`range_date <= ${f.to}::date`);
  if (f.overdueFrom !== null) conditions.push(Prisma.sql`overdue_age_days >= ${f.overdueFrom}::int`);
  if (f.overdueFrom !== null && f.overdueTo !== null) conditions.push(Prisma.sql`overdue_age_days <= ${f.overdueTo}::int`);
  if (f.lateVsPlan) conditions.push(Prisma.sql`late_vs_plan`);
  if (f.rejectedTwice) conditions.push(Prisma.sql`rejected_twice`);
  if (f.lookAhead !== null) conditions.push(Prisma.sql`${f.lookAhead}::text = ANY(look_ahead)`);
  if (f.q !== null) conditions.push(searchCondition(f.q));
  return conditions;
}

/** Joins the search values for `q` (SQL `chr(1)`): a control character, which a typed needle practically never holds. */
const SEARCH_SEPARATOR = '\u0001';

/**
 * Some search value contains `q`. strpos, not LIKE: nothing to escape; both sides were lower-cased by JavaScript, as
 * the in-memory filter does. A needle without the separator is in some value exactly when it is in the values joined by
 * the separator, and that form has no subquery per row, so the scan can run in parallel workers. Any other needle (also
 * the empty one) keeps the per-value form.
 */
function searchCondition(q: string): Prisma.Sql {
  return q !== '' && !q.includes(SEARCH_SEPARATOR)
    ? Prisma.sql`strpos(array_to_string(search_values, chr(1)), ${q}::text) > 0`
    : Prisma.sql`EXISTS (SELECT 1 FROM unnest(search_values) AS s(value) WHERE strpos(s.value, ${q}::text) > 0)`;
}

/**
 * The filter is the latest live rows of the projects, with nothing else asked: the partial index
 * register_rows_live_latest_order_idx holds every row it matches, with the project beside it, so the total is counted
 * from the index alone (and in the default order the page stops after one page).
 */
function isLiveLatestOnly(f: RegisterFilterParams): boolean {
  // Decided by counting the conditions (the log type when asked and the revision state; NOT removed and NOT retired),
  // so a filter added later falls back to the other shape by itself. A wrong decision costs only speed, never rows:
  // both shapes use the same whereOf and orderBy. Never put a condition or an order into one shape only.
  const scope = f.logTypes.length === 0 ? 1 : 2;
  return f.revisionStates.length === 1 && f.revisionStates[0] === 'L' && !f.includeRemoved && !f.includeRetired &&
    dimensions(f).length === scope && flags(f).length === 2;
}

function whereOf(f: RegisterFilterParams): Prisma.Sql {
  const scope = isOneOf(Prisma.sql`project_id`, f.projectIds, Prisma.sql`uuid`);
  return Prisma.sql`WHERE ${Prisma.join([scope, ...dimensions(f), ...flags(f)], ' AND ')}`;
}

/**
 * One page of the register and the total, in ONE statement (one snapshot): a page past the end still has its total.
 * The ids come in the register's order. Two shapes with the same result, chosen by what is cheaper to count
 * (ADR-0029 WP-D3, measured on 100 projects x 5,000 rows):
 * - the latest live rows only: the count and the page are separate subqueries, each with its own plan (the count from
 *   the partial index alone; in the default order the page from its order);
 * - any other filter: the matched rows are read once (their id, Rev., Ref. key and the sort key only), then counted and
 *   sorted.
 */
export async function registerPage(
  db: DbClient,
  filter: RegisterFilterParams,
  sort: RegisterSortParams,
  page: { readonly skip: number; readonly take: number },
): Promise<{ total: number; ids: string[] }> {
  if (filter.projectIds.length === 0) return { total: 0, ids: [] };
  const where = whereOf(filter);
  const pageOf = Prisma.sql`${orderBy(sort)} OFFSET ${page.skip}::int LIMIT ${page.take}::int`;
  const rows = await db.$queryRaw<{ total: number; ids: string[] }[]>(
    isLiveLatestOnly(filter)
      ? Prisma.sql`
    SELECT (SELECT count(*) FROM register_rows ${where})::int AS total,
           ARRAY(SELECT id::text AS page_id FROM register_rows ${where} ${pageOf}) AS ids`
      : Prisma.sql`
    WITH m AS (SELECT ${matchedColumns(sort)} FROM register_rows ${where})
    SELECT (SELECT count(*) FROM m)::int AS total, ARRAY(SELECT id::text AS page_id FROM m ${pageOf}) AS ids`,
  );
  const row = rows[0];
  return { total: row?.total ?? 0, ids: row?.ids ?? [] };
}

/** What the order of the matched rows reads: id, Rev., the Ref. key and the sort field's column. */
function matchedColumns(sort: RegisterSortParams): Prisma.Sql {
  const { column } = sortColumnOf(sort);
  const base = [Prisma.sql`id`, Prisma.sql`rev`, Prisma.sql`submittal_ref_sort`];
  return Prisma.join(column === null ? base : [...base, column], ', ');
}

/** Every matching id in the register's order (the Excel export reads the rows in chunks of these). */
export async function registerIds(
  db: DbClient,
  filter: RegisterFilterParams,
  sort: RegisterSortParams,
): Promise<string[]> {
  if (filter.projectIds.length === 0) return [];
  const rows = await db.$queryRaw<{ rowId: string }[]>(Prisma.sql`
    SELECT id::text AS "rowId" FROM register_rows ${whereOf(filter)} ${orderBy(sort)}`);
  return rows.map((r) => r.rowId);
}

/**
 * The ids of every row that shares project, log type and Ref. key with one of `ids`, in every lifecycle state (the
 * whole Ref. a page row is presented with: revision state, rejections and the revision count are per Ref.).
 */
export async function registerRefRowIds(db: DbClient, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT r.id::text AS id FROM register_rows r
    WHERE (r.project_id, r.log_type, r.ref_key) IN (
      SELECT project_id, log_type, ref_key FROM register_rows WHERE id = ANY(${[...ids]}::uuid[]))
    ORDER BY r.project_id, r.log_type, r.ref_key, r.rev, r.id`);
  return rows.map((r) => r.id);
}
