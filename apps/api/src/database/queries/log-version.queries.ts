import { Prisma, type LogType } from '../generated/client';
import type { DbClient } from '../transaction-runner';

export interface LogVersionRow {
  readonly projectId: string;
  readonly logType: LogType;
  /** Text: a bigint, only ever compared. */
  readonly version: string;
}

/**
 * The versions of the logs of these projects the caller may see (ADR-0020; row-level security as for the rows). A log
 * without any row yet has none. The number changes with every write to its rows or corrections and is never used twice.
 */
export async function logVersionsOf(db: DbClient, projectIds: readonly string[]): Promise<LogVersionRow[]> {
  if (projectIds.length === 0) return [];
  return db.$queryRaw<LogVersionRow[]>(Prisma.sql`
    SELECT project_id::text AS "projectId", log_type::text AS "logType", version::text AS version
    FROM log_versions WHERE project_id = ANY(${[...projectIds]}::uuid[])`);
}
