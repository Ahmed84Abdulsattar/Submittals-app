import { Prisma, type LogType } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * Reporting SQL: the only raw SQL of the app lives under `src/database/queries/**`, always parameterised
 * (Prisma.sql tagged templates bind every value; nothing is concatenated).
 *
 * The views are defined in migration 20261117091000. They return COUNTS only: rates are computed in
 * packages/domain (CONTRIBUTING.md 4.6), never in SQL.
 */

export interface KpiLatestCountRow {
  readonly discipline: string;
  readonly groupName: string;
  readonly subcontractor: string;
  readonly status: string;
  readonly kpiCategory: string;
  readonly rows: number;
  readonly overdueRows: number;
  readonly awaitingReturnRows: number;
}

export interface MonthlyProgressRow {
  /** First day of the month, YYYY-MM-DD. */
  readonly month: string;
  readonly submitted: number;
  readonly approved: number;
}

/** Rebuilds the KPI read models; call it in the sync job right after the transaction that applied a run. */
export async function refreshKpiViews(db: DbClient): Promise<void> {
  await db.$executeRaw`SELECT refresh_kpi_views()`;
}

/** Counts of latest (L) live rows of one project and log type, by discipline / group / subcontractor / status. */
export async function kpiLatestCounts(
  db: DbClient,
  params: { readonly projectId: string; readonly logType: LogType },
): Promise<KpiLatestCountRow[]> {
  return db.$queryRaw<KpiLatestCountRow[]>(Prisma.sql`
    SELECT discipline, group_name AS "groupName", subcontractor, status, kpi_category AS "kpiCategory",
           rows, overdue_rows AS "overdueRows", awaiting_return_rows AS "awaitingReturnRows"
    FROM v_kpi_latest
    WHERE project_id = ${params.projectId}::uuid AND log_type = ${params.logType}::"LogType"
    ORDER BY discipline, group_name, subcontractor, status`);
}

/**
 * kpiLatestCounts of many projects in ONE statement (the project list / portfolio read N projects at once; perf P1).
 * Same rows and order per project as kpiLatestCounts, plus the project; [] for no ids.
 */
export async function kpiLatestCountsOfProjects(
  db: DbClient,
  params: { readonly projectIds: readonly string[]; readonly logType: LogType },
): Promise<(KpiLatestCountRow & { readonly projectId: string })[]> {
  if (params.projectIds.length === 0) return [];
  return db.$queryRaw<(KpiLatestCountRow & { readonly projectId: string })[]>(Prisma.sql`
    SELECT project_id::text AS "projectId", discipline, group_name AS "groupName", subcontractor, status,
           kpi_category AS "kpiCategory", rows, overdue_rows AS "overdueRows", awaiting_return_rows AS "awaitingReturnRows"
    FROM v_kpi_latest
    WHERE project_id = ANY(${[...params.projectIds]}::uuid[]) AND log_type = ${params.logType}::"LogType"
    ORDER BY project_id, discipline, group_name, subcontractor, status`);
}

/** Submitted / approved per month, every revision (the template's monthly progress), oldest first. */
export async function monthlyProgress(
  db: DbClient,
  params: { readonly projectId: string; readonly logType: LogType; readonly fromMonth: string; readonly toMonth: string },
): Promise<MonthlyProgressRow[]> {
  return db.$queryRaw<MonthlyProgressRow[]>(Prisma.sql`
    SELECT to_char(month, 'YYYY-MM-DD') AS month, submitted, approved
    FROM v_kpi_monthly
    WHERE project_id = ${params.projectId}::uuid AND log_type = ${params.logType}::"LogType"
      AND month >= ${params.fromMonth}::date AND month <= ${params.toMonth}::date
    ORDER BY month`);
}

/** Planned rows not yet submitted whose planned date is before the report date ("late vs plan"): needs "today". */
export async function lateVsPlanCount(
  db: DbClient,
  params: { readonly projectId: string; readonly logType: LogType; readonly reportDate: string },
): Promise<number> {
  const rows = await db.$queryRaw<{ count: number }[]>(Prisma.sql`
    SELECT count(*)::int AS count
    FROM v_submittal_effective
    WHERE project_id = ${params.projectId}::uuid AND log_type = ${params.logType}::"LogType"
      AND revision_state = 'L' AND status = 'NS'
      AND planned_submission_date < ${params.reportDate}::date`);
  return rows[0]?.count ?? 0;
}
