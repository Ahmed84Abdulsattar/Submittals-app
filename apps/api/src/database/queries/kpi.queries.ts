import { Prisma, type LogType } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * Reporting SQL: the only raw SQL of the app lives under `src/database/queries/**`, always parameterised
 * (Prisma.sql tagged templates bind every value; nothing is concatenated).
 *
 * The view is defined in migration 20261223100000. It returns COUNTS only: rates are computed in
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

/** Counts the latest rows of one log again (`v_kpi_latest`), in the transaction that changed them. */
export async function refreshLogKpis(db: DbClient, log: { readonly projectId: string; readonly logType: LogType }): Promise<void> {
  await db.$executeRaw`SELECT refresh_log_kpis(${log.projectId}::uuid, ${log.logType}::"LogType")`;
}

/**
 * Counts of latest (L) live rows of many projects and one log type, by discipline / group / subcontractor / status, in ONE
 * statement (the project list reads N projects at once; perf P1). [] for no ids.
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
