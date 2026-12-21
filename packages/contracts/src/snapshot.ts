import { z } from 'zod';
import {
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  IsoMonthSchema,
  MAX_LONG_TEXT,
  PageParamsSchema,
  listOf,
  pageOf,
} from './common';
import { LogTypeSchema } from './enums';
import { KpiSummarySchema, MonthlyProgressSchema, SubcontractorKpisSchema } from './kpi';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';
import { SubmittalSchema } from './submittal';

/**
 * Frozen month-end reports (ADR-0010): confirmed by an admin, or frozen automatically when nobody confirms the draft in
 * time (A4); read-only, every version kept. The written part is in month-report.ts.
 */

export const MonthStateSchema = z.enum(['LIVE', 'NOT_CLOSED', 'CLOSED']);

/** One row of the Progress month list: the current month is LIVE, ended months are NOT_CLOSED until an admin closes them. */
export const MonthStatusSchema = z.object({
  month: IsoMonthSchema,
  state: MonthStateSchema,
  latestVersion: z.number().int().min(1).nullable(),
});

/**
 * CLOSE: confirmed by an admin; AUTO: frozen by the system when nobody confirmed in time (ADR-0010 A4); BASELINE: an old
 * month closed at go-live from the log as it was that day, so shown as reconstructed (A5); RECLOSE: a new version.
 */
export const SnapshotTriggerSchema = z.enum(['CLOSE', 'AUTO', 'BASELINE', 'RECLOSE']);
const UserRefSchema = z.object({ id: IdSchema, name: z.string() });

/** Audit-trail entry of one snapshot version. */
export const SnapshotVersionSchema = z.object({
  projectId: IdSchema,
  logType: LogTypeSchema,
  month: IsoMonthSchema,
  version: z.number().int().min(1),
  trigger: SnapshotTriggerSchema,
  /** Required for RECLOSE and BASELINE. */
  reason: z.string().nullable(),
  closedAt: IsoDateTimeSchema,
  /** Null when the system froze the month (AUTO). */
  closedBy: UserRefSchema.nullable(),
});

/** The frozen figures: `kpis` is a summary (rates included), the rest is detail. */
export const MonthEndSnapshotSchema = SnapshotVersionSchema.extend({
  /** Last day of the month: the report date of every date-based value. */
  reportDate: IsoDateSchema,
  /** Target and review days in force at closing time. */
  rejectionTarget: z.number().min(0).max(1),
  reviewDaysRev0: z.number().int().min(1),
  reviewDaysResubmission: z.number().int().min(1),
  /** Summary part (rates next to counts). */
  kpis: KpiSummarySchema,
  /** Detail part (counts as in Excel). */
  subcontractors: z.array(SubcontractorKpisSchema),
  monthlyProgress: MonthlyProgressSchema,
  sourceFiles: z.array(
    z.object({
      id: IdSchema,
      eTag: z.string().nullable(),
      lastSavedAt: IsoDateTimeSchema.nullable(),
    }),
  ),
});

/** GET /projects, /portfolio/projects, .../months, .../filter-options, /portfolio/snapshots/{month}: one log type, SD when absent (D40). */
export const LogTypeQuerySchema = z.strictObject({ logType: LogTypeSchema.default('SD') });

/** Sum of the selected log type's project snapshots of a month (never across logs); rates recomputed from the sums. */
export const PortfolioSnapshotSchema = z.object({
  month: IsoMonthSchema,
  logType: LogTypeSchema,
  projectIds: z.array(IdSchema),
  /** Active projects with no closed snapshot of this log type for the month (not part of the sums). */
  missingProjectIds: z.array(IdSchema),
  kpis: KpiSummarySchema,
});

export const MonthStatusListSchema = listOf(MonthStatusSchema);

/**
 * GET /months/awaiting-close (admin, D62: shown in the app instead of the reminder e-mail). Every ended month an admin
 * has not closed yet, over the ACTIVE projects, newest month first, then by project code. Only a month with a draft
 * (the one that just ended) has `autoFreezeOn`; older months wait until an admin closes them.
 */
export const MonthAwaitingCloseSchema = z.object({
  project: z.object({ id: IdSchema, code: z.string(), name: z.string() }),
  month: IsoMonthSchema,
  /** The log types with data that are not closed for the month (each log type is closed on its own, D40). */
  logTypes: z.array(LogTypeSchema).min(1),
  /** The day the draft is frozen automatically if nobody confirms it; null without a draft. */
  autoFreezeOn: IsoDateSchema.nullable(),
});
export const MonthAwaitingCloseListSchema = listOf(MonthAwaitingCloseSchema);
export const SnapshotVersionListSchema = listOf(SnapshotVersionSchema);

/** Frozen L rows of a closed month, paged like the register. */
export const SnapshotRowPageSchema = pageOf(SubmittalSchema);

/** POST .../snapshots/{month}/close (optional body): one log type, or every log type of the project when omitted. */
export const CloseMonthSchema = z.strictObject({ logType: LogTypeSchema.optional() });

/** POST .../snapshots/{month}/reclose */
export const RecloseSnapshotSchema = z.strictObject({
  logType: LogTypeSchema.optional(),
  reason: z.string().trim().min(10).max(MAX_LONG_TEXT),
});

/** POST /projects/{projectId}/months/baseline (admin): closes every waiting month up to and including `upTo`, oldest first. */
export const CloseBaselineSchema = z.strictObject({
  upTo: IsoMonthSchema,
  reason: z.string().trim().min(10).max(MAX_LONG_TEXT),
});
/** The months that were closed, oldest first. */
export const BaselineResultSchema = z.object({ months: z.array(IsoMonthSchema).min(1) });

/**
 * POST /portfolio/snapshots/{month}/close (202, system review M4): the close runs in the background, one job per project.
 * `queued` lists the active projects the caller sees that still had an open log of the month, in the project list's
 * order; empty = nothing was left to close. Each project's snapshot appears at GET /projects/{projectId}/snapshots/{month}.
 */
export const PortfolioCloseQueuedSchema = z.object({
  month: IsoMonthSchema,
  queued: z.array(z.object({ projectId: IdSchema, code: z.string() })),
});

export const SnapshotQuerySchema = z.strictObject({
  /** A snapshot is per log type: the SD, MS and AB reports are separate; SD when absent (ADR-0015 B). */
  logType: LogTypeSchema.default('SD'),
  version: z.number().int().min(1).optional(),
});

export const SnapshotRowQuerySchema = z.strictObject({
  logType: LogTypeSchema.default('SD'),
  version: z.number().int().min(1).optional(),
  ...PageParamsSchema.shape,
});

const SNAPSHOT_SHAPE: QueryShape = {
  listKeys: [],
  numberKeys: ['page', 'pageSize', 'version'],
  sortKey: 'sort',
};

export const snapshotQueryToParams = (q: SnapshotQuery | SnapshotRowQuery | LogTypeQuery) =>
  queryToParams(q, SNAPSHOT_SHAPE);
export const snapshotQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, SNAPSHOT_SHAPE, SnapshotQuerySchema);
export const snapshotRowQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, SNAPSHOT_SHAPE, SnapshotRowQuerySchema);
export const logTypeQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, SNAPSHOT_SHAPE, LogTypeQuerySchema);

export type MonthAwaitingClose = z.infer<typeof MonthAwaitingCloseSchema>;
export type MonthAwaitingCloseList = z.infer<typeof MonthAwaitingCloseListSchema>;
export type MonthState = z.infer<typeof MonthStateSchema>;
export type MonthStatus = z.infer<typeof MonthStatusSchema>;
export type SnapshotTrigger = z.infer<typeof SnapshotTriggerSchema>;
export type SnapshotVersion = z.infer<typeof SnapshotVersionSchema>;
export type MonthEndSnapshot = z.infer<typeof MonthEndSnapshotSchema>;
export type PortfolioSnapshot = z.infer<typeof PortfolioSnapshotSchema>;
export type MonthStatusList = z.infer<typeof MonthStatusListSchema>;
export type SnapshotVersionList = z.infer<typeof SnapshotVersionListSchema>;
export type SnapshotRowPage = z.infer<typeof SnapshotRowPageSchema>;
export type RecloseSnapshot = z.infer<typeof RecloseSnapshotSchema>;
export type CloseBaseline = z.infer<typeof CloseBaselineSchema>;
export type BaselineResult = z.infer<typeof BaselineResultSchema>;
export type PortfolioCloseQueued = z.infer<typeof PortfolioCloseQueuedSchema>;
export type CloseMonth = z.infer<typeof CloseMonthSchema>;
export type SnapshotQuery = z.infer<typeof SnapshotQuerySchema>;
export type SnapshotRowQuery = z.infer<typeof SnapshotRowQuerySchema>;
export type LogTypeQuery = z.infer<typeof LogTypeQuerySchema>;

/** Format of a month-end export (`.../snapshots/{month}/export.{format}`). */
export const SnapshotExportFormatSchema = z.enum(['xlsx', 'pdf']);
export type SnapshotExportFormat = z.infer<typeof SnapshotExportFormatSchema>;
