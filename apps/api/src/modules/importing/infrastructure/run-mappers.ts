import type { RowWarning, SkippedRow, SyncCounts, SyncRun } from '@innovo/contracts';
import type { Prisma } from '../../../database';

/** Rows of the run tables to contract shapes (and the JSON columns back to typed values). */

export const WITH_HOLDS = { holds: { orderBy: { createdAt: 'asc' } } } as const;
export type RunRow = Prisma.SyncRunGetPayload<{ include: typeof WITH_HOLDS }>;

/** JSON column to a typed value: the application wrote it, so the shape is its own. */
const jsonAs = <T>(value: Prisma.JsonValue): T => value as unknown as T;

export const toJson = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

const isHoldCode = (code: string): code is SyncRun['holds'][number]['code'] =>
  code === 'MANY_ROWS_REMOVED' || code === 'EMPTY_FILE_WOULD_REMOVE_ALL' || code === 'TOO_MANY_SKIPPED' || code === 'LEGACY_SWITCH';

export function toRunView(row: RunRow): SyncRun {
  return {
    id: row.id,
    trigger: row.trigger,
    fileId: row.fileId,
    projectId: row.projectId,
    logType: row.logType,
    source: row.source,
    dryRun: row.dryRun,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt === null ? null : row.finishedAt.toISOString(),
    status: row.status,
    counts: jsonAs<SyncCounts>(row.counts),
    rejectReason: row.rejectReason === null ? null : jsonAs<NonNullable<SyncRun['rejectReason']>>(row.rejectReason),
    holds: row.holds.flatMap((h) =>
      isHoldCode(h.code) ? [{ code: h.code, message: h.message, legacyRowsToRetire: h.legacyRowsToRetire }] : [],
    ),
    fileWarnings: jsonAs<SyncRun['fileWarnings']>(row.fileWarnings),
    createdProject: row.createdProject,
  };
}

export const toWarningView = (row: Prisma.RowWarningGetPayload<object>): RowWarning => ({
  id: row.id,
  syncRunId: row.syncRunId,
  fileId: row.fileId,
  logType: row.logType,
  row: row.rowNumber,
  code: jsonAs<RowWarning['code']>(row.code),
  field: row.field,
  message: row.message,
  details: row.details === null ? null : jsonAs<NonNullable<RowWarning['details']>>(row.details),
});

export const toSkippedView = (row: Prisma.SkippedRowGetPayload<object>): SkippedRow => ({
  syncRunId: row.syncRunId,
  fileId: row.fileId,
  sheet: row.sheet,
  row: row.rowNumber,
  ref: row.ref,
  reason: jsonAs<SkippedRow['reason']>(row.reason),
  fields: row.fields,
});
