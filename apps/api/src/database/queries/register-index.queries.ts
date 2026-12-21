import { Prisma, type LogType } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * Writes and stamps of the register index (ADR-0029 sections 1-2, migration 20261225100000). Every value is computed by
 * `registerIndexOf` in the submittals domain and only stored here; the SQL derives nothing. Row-level security applies
 * as for the rows (member policy); the caller holds the lock of the log when it writes.
 */

/** The stamp of one log: its current version and, when indexed, the stamp the index was built for. */
export interface RegisterStampRow {
  readonly projectId: string;
  readonly logType: LogType;
  /** `log_versions.version` as text; '0' when the log has no log_versions row (no rows yet). */
  readonly version: string;
  /** The four stamp values of `register_logs`; all null when the log was never indexed. */
  readonly indexedVersion: string | null;
  readonly settingsHash: string | null;
  /** 'YYYY-MM-DD'. */
  readonly businessDay: string | null;
  readonly rulesRevision: number | null;
  /** ADR-0030: the KPI_DIGEST_REVISION the stored digest was built with; null when the log was never indexed. */
  readonly digestRevision: number | null;
  /** ADR-0030: a digest is stored (SQL NOT NULL); false when the log was never indexed. */
  readonly hasKpiDigest: boolean;
}

/** One `register_rows` row as `registerIndexOf` builds it; dates are 'YYYY-MM-DD'. */
export interface RegisterRowRecord {
  readonly id: string;
  readonly projectId: string;
  readonly logType: LogType;
  readonly removed: boolean;
  readonly retired: boolean;
  readonly revisionState: string;
  readonly status: string | null;
  readonly statusSort: string | null;
  /** Null only for an empty Ref. (`sortKeyOf('')`): last, as an empty value. */
  readonly submittalRefSort: string | null;
  readonly refKey: string;
  readonly rev: number;
  readonly disciplineSort: string | null;
  readonly categorySort: string | null;
  readonly groupSort: string | null;
  readonly subcontractorSort: string | null;
  readonly disciplineKey: string;
  readonly categoryKey: string;
  readonly groupKey: string;
  readonly subcontractorKeys: readonly string[];
  readonly location1Key: string | null;
  readonly location2Key: string | null;
  readonly location3Key: string | null;
  readonly rangeDate: string | null;
  readonly plannedSubmissionDate: string | null;
  readonly dateSubmitted: string | null;
  readonly dateReturned: string | null;
  readonly dueDate: string | null;
  readonly daysUnderReview: number | null;
  readonly submissionDelayDays: number | null;
  readonly overdueDays: number;
  readonly overdueAgeDays: number | null;
  readonly lateVsPlan: boolean;
  readonly rejectedTwice: boolean;
  readonly lookAhead: readonly string[];
  readonly searchValues: readonly string[];
  readonly contentHash: string;
}

export interface RegisterLogRecord {
  readonly projectId: string;
  readonly logType: LogType;
  readonly settingsHash: string;
  /** 'YYYY-MM-DD': `clock.today()` the rows were evaluated for. */
  readonly businessDay: string;
  readonly rulesRevision: number;
  /** Per option list, the distinct trimmed values of the live rows in first-seen order (stored as jsonb). */
  readonly filterValues: unknown;
  readonly rowCount: number;
  /** ADR-0030: the KPI digest of the log (opaque, from `digestOf`); absent, null or undefined stores SQL NULL. */
  readonly kpiDigest?: unknown;
  /** ADR-0030: KPI_DIGEST_REVISION the digest was built with; absent = 0 (never built). */
  readonly digestRevision?: number;
}

/** Rows per statement: one jsonb parameter each, so no bind-parameter limit; bounded to keep a statement small. */
const UPSERT_CHUNK = 1_000;

const inScope = (projectIds: readonly string[] | null, logType: LogType | null): Prisma.Sql =>
  Prisma.sql`${projectIds === null ? Prisma.sql`true` : Prisma.sql`project_id = ANY(${[...projectIds]}::uuid[])`}
    AND ${logType === null ? Prisma.sql`true` : Prisma.sql`log_type = ${logType}::"LogType"`}`;

/**
 * The stamps of the logs that have a version or an index (one statement). `null` = every project / every log type (the
 * scan job, as SYSTEM). A log in neither table has no rows and nothing to index; it is not returned.
 */
export async function registerStampsOf(
  db: DbClient,
  projectIds: readonly string[] | null,
  logType: LogType | null,
): Promise<RegisterStampRow[]> {
  if (projectIds !== null && projectIds.length === 0) return [];
  const scope = inScope(projectIds, logType);
  return db.$queryRaw<RegisterStampRow[]>(Prisma.sql`
    SELECT coalesce(v.project_id, r.project_id)::text AS "projectId", coalesce(v.log_type, r.log_type)::text AS "logType",
           coalesce(v.version, 0)::text AS version, r.log_version::text AS "indexedVersion",
           r.settings_hash AS "settingsHash", to_char(r.business_day, 'YYYY-MM-DD') AS "businessDay",
           r.rules_revision AS "rulesRevision", r.digest_revision AS "digestRevision",
           coalesce(r.has_kpi_digest, false) AS "hasKpiDigest"
    FROM (SELECT project_id, log_type, version FROM log_versions WHERE ${scope}) v
    FULL JOIN (SELECT project_id, log_type, log_version, settings_hash, business_day, rules_revision, digest_revision,
                      kpi_digest IS NOT NULL AS has_kpi_digest
               FROM register_logs WHERE ${scope}) r
      ON r.project_id = v.project_id AND r.log_type = v.log_type
    ORDER BY 1, 2`);
}

/** The content hash of every indexed row of one log: the build writes only the rows whose hash differs. */
export async function registerHashesOf(
  db: DbClient,
  projectId: string,
  logType: LogType,
): Promise<{ id: string; contentHash: string }[]> {
  return db.$queryRaw<{ id: string; contentHash: string }[]>(Prisma.sql`
    SELECT id::text AS id, content_hash AS "contentHash" FROM register_rows
    WHERE project_id = ${projectId}::uuid AND log_type = ${logType}::text`);
}

const toJson = (r: RegisterRowRecord) => ({
  id: r.id, project_id: r.projectId, log_type: r.logType, removed: r.removed, retired: r.retired,
  revision_state: r.revisionState, status: r.status, status_sort: r.statusSort, submittal_ref_sort: r.submittalRefSort,
  ref_key: r.refKey, rev: r.rev, discipline_sort: r.disciplineSort, category_sort: r.categorySort, group_sort: r.groupSort,
  subcontractor_sort: r.subcontractorSort, discipline_key: r.disciplineKey, category_key: r.categoryKey,
  group_key: r.groupKey, subcontractor_keys: [...r.subcontractorKeys], location1_key: r.location1Key,
  location2_key: r.location2Key, location3_key: r.location3Key, range_date: r.rangeDate,
  planned_submission_date: r.plannedSubmissionDate, date_submitted: r.dateSubmitted, date_returned: r.dateReturned,
  due_date: r.dueDate, days_under_review: r.daysUnderReview, submission_delay_days: r.submissionDelayDays,
  overdue_days: r.overdueDays, overdue_age_days: r.overdueAgeDays, late_vs_plan: r.lateVsPlan,
  rejected_twice: r.rejectedTwice, look_ahead: [...r.lookAhead], search_values: [...r.searchValues],
  content_hash: r.contentHash,
});

/** The columns of `register_rows` after `id`, in the order of the recordset below. */
const COLUMNS = Prisma.sql`project_id, log_type, removed, retired, revision_state, status, status_sort, submittal_ref_sort,
  ref_key, rev, discipline_sort, category_sort, group_sort, subcontractor_sort, discipline_key, category_key, group_key,
  subcontractor_keys, location1_key, location2_key, location3_key, range_date, planned_submission_date, date_submitted,
  date_returned, due_date, days_under_review, submission_delay_days, overdue_days, overdue_age_days, late_vs_plan,
  rejected_twice, look_ahead, search_values, content_hash`;

// log_type is read as the enum (an unknown value fails here) and stored as text (register_rows.log_type is TEXT).
const RECORD = Prisma.sql`u(id uuid, project_id uuid, log_type "LogType", removed boolean, retired boolean,
  revision_state "RevisionState", status text, status_sort text, submittal_ref_sort text, ref_key text, rev int,
  discipline_sort text, category_sort text, group_sort text, subcontractor_sort text, discipline_key text,
  category_key text, group_key text, subcontractor_keys text[], location1_key text, location2_key text,
  location3_key text, range_date date, planned_submission_date date, date_submitted date, date_returned date,
  due_date date, days_under_review int, submission_delay_days int, overdue_days int, overdue_age_days int,
  late_vs_plan boolean, rejected_twice boolean, look_ahead text[], search_values text[], content_hash text)`;

const UPDATE_SET = Prisma.sql`project_id = EXCLUDED.project_id, log_type = EXCLUDED.log_type, removed = EXCLUDED.removed,
  retired = EXCLUDED.retired, revision_state = EXCLUDED.revision_state, status = EXCLUDED.status,
  status_sort = EXCLUDED.status_sort, submittal_ref_sort = EXCLUDED.submittal_ref_sort, ref_key = EXCLUDED.ref_key,
  rev = EXCLUDED.rev, discipline_sort = EXCLUDED.discipline_sort, category_sort = EXCLUDED.category_sort,
  group_sort = EXCLUDED.group_sort, subcontractor_sort = EXCLUDED.subcontractor_sort,
  discipline_key = EXCLUDED.discipline_key, category_key = EXCLUDED.category_key, group_key = EXCLUDED.group_key,
  subcontractor_keys = EXCLUDED.subcontractor_keys, location1_key = EXCLUDED.location1_key,
  location2_key = EXCLUDED.location2_key, location3_key = EXCLUDED.location3_key, range_date = EXCLUDED.range_date,
  planned_submission_date = EXCLUDED.planned_submission_date, date_submitted = EXCLUDED.date_submitted,
  date_returned = EXCLUDED.date_returned, due_date = EXCLUDED.due_date, days_under_review = EXCLUDED.days_under_review,
  submission_delay_days = EXCLUDED.submission_delay_days, overdue_days = EXCLUDED.overdue_days,
  overdue_age_days = EXCLUDED.overdue_age_days, late_vs_plan = EXCLUDED.late_vs_plan,
  rejected_twice = EXCLUDED.rejected_twice, look_ahead = EXCLUDED.look_ahead, search_values = EXCLUDED.search_values,
  content_hash = EXCLUDED.content_hash`;

/**
 * Inserts or replaces index rows, 1,000 per statement as ONE jsonb parameter (nothing concatenated). A row whose hash is
 * already stored is left as it is. [] sends no statement.
 */
export async function upsertRegisterRows(db: DbClient, rows: readonly RegisterRowRecord[]): Promise<void> {
  for (let at = 0; at < rows.length; at += UPSERT_CHUNK) {
    const chunk = rows.slice(at, at + UPSERT_CHUNK).map(toJson);
    await db.$executeRaw(Prisma.sql`
      INSERT INTO register_rows (id, ${COLUMNS})
      SELECT u.id, ${COLUMNS} FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS ${RECORD}
      ON CONFLICT (id) DO UPDATE SET ${UPDATE_SET}
      WHERE register_rows.content_hash IS DISTINCT FROM EXCLUDED.content_hash`);
  }
}

/** Removes index rows whose submittal row is gone from the log ([] sends no statement). */
export async function deleteRegisterRows(db: DbClient, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.$executeRaw(Prisma.sql`DELETE FROM register_rows WHERE id = ANY(${[...ids]}::uuid[])`);
}

/** SQL NULL for no digest: JSON.stringify(null) would store the JSON value null, which is NOT NULL in SQL. */
const digestJson = (digest: unknown): string | null =>
  digest === null || digest === undefined ? null : JSON.stringify(digest);

/**
 * Stamps a log as built. The version is read IN this statement, so it must run after the last write of the
 * transaction to the log's rows and corrections (their triggers have bumped it by then). Returns the stored version
 * ('0' = the log has no log_versions row).
 */
export async function upsertRegisterLog(db: DbClient, log: RegisterLogRecord): Promise<string> {
  const rows = await db.$queryRaw<{ version: string }[]>(Prisma.sql`
    INSERT INTO register_logs AS l (project_id, log_type, log_version, settings_hash, business_day, rules_revision,
                                    filter_values, row_count, kpi_digest, digest_revision, rebuilt_at)
    VALUES (${log.projectId}::uuid, ${log.logType}::"LogType",
            coalesce((SELECT version FROM log_versions
                      WHERE project_id = ${log.projectId}::uuid AND log_type = ${log.logType}::"LogType"), 0),
            ${log.settingsHash}, ${log.businessDay}::date, ${log.rulesRevision}::int,
            ${JSON.stringify(log.filterValues)}::jsonb, ${log.rowCount}::int, ${digestJson(log.kpiDigest)}::jsonb,
            ${log.digestRevision ?? 0}::int, now())
    ON CONFLICT (project_id, log_type) DO UPDATE SET log_version = EXCLUDED.log_version,
      settings_hash = EXCLUDED.settings_hash, business_day = EXCLUDED.business_day,
      rules_revision = EXCLUDED.rules_revision, filter_values = EXCLUDED.filter_values, row_count = EXCLUDED.row_count,
      kpi_digest = EXCLUDED.kpi_digest, digest_revision = EXCLUDED.digest_revision, rebuilt_at = EXCLUDED.rebuilt_at
    RETURNING l.log_version::text AS version`);
  return rows[0]?.version ?? '0';
}

/**
 * The stored filter option values of the asked logs, in the order of `projectIds` (then SD, MS, AB): the endpoints merge
 * them in that order, so the first spelling of a value wins as it does over the rows. `logType` null = every log type.
 */
export async function registerFilterValuesOf(
  db: DbClient,
  projectIds: readonly string[],
  logType: LogType | null,
): Promise<{ projectId: string; logType: LogType; filterValues: unknown }[]> {
  if (projectIds.length === 0) return [];
  const ids = [...projectIds];
  return db.$queryRaw<{ projectId: string; logType: LogType; filterValues: unknown }[]>(Prisma.sql`
    SELECT project_id::text AS "projectId", log_type::text AS "logType", filter_values AS "filterValues"
    FROM register_logs WHERE ${inScope(ids, logType)}
    ORDER BY array_position(${ids}::uuid[], project_id), log_type`);
}

/** ADR-0030: a stored KPI digest of one log. */
export interface KpiDigestRow {
  readonly projectId: string;
  readonly logType: LogType;
  readonly digestRevision: number;
  /** The value `digestOf` returned, as JSON gave it back. */
  readonly kpiDigest: unknown;
}

/**
 * The stored KPI digests of the asked logs, in the order of `projectIds` (ADR-0030 section 3; the guard has made them
 * fresh first). Logs without a stored digest are left out: the caller computes the digest of no rows itself.
 */
export async function kpiDigestsOf(db: DbClient, projectIds: readonly string[], logType: LogType): Promise<KpiDigestRow[]> {
  if (projectIds.length === 0) return [];
  const ids = [...projectIds];
  return db.$queryRaw<KpiDigestRow[]>(Prisma.sql`
    SELECT project_id::text AS "projectId", log_type::text AS "logType", digest_revision AS "digestRevision",
           kpi_digest AS "kpiDigest"
    FROM register_logs
    WHERE project_id = ANY(${ids}::uuid[]) AND log_type = ${logType}::"LogType" AND kpi_digest IS NOT NULL
    ORDER BY array_position(${ids}::uuid[], project_id)`);
}
