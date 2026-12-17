import { z } from 'zod';
import {
  IdListSchema,
  IdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  PageParamsSchema,
  pageOf,
} from './common';
import { DashboardCheckSchema } from './dashboard-check';
import { LogTypeSchema } from './enums';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';
import { FileWarningSchema } from './sync';
import { SyncHoldSchema } from './sync-codes';
import { UploadFormatSchema } from './import-flow';

/**
 * Import area v2 (docs/product/import-area.md, D32 to D35): one list of every uploaded or synced file, the rows held
 * for review, and the Import hub. All routes need `sync:manage` (admin). Plain words only; the codes below are what the
 * UI maps to "In use", "Replaced", "Undone", "Waiting for you", "Refused".
 */

export const FileStatusSchema = z.enum(['IN_USE', 'REPLACED', 'UNDONE', 'WAITING', 'REFUSED']);
export const FileOriginSchema = z.enum(['UPLOAD', 'SHAREPOINT']);

export const FileProjectSchema = z.object({
  id: IdSchema,
  code: z.string(),
  name: z.string(),
});

export const FileUserSchema = z.object({ id: IdSchema, name: z.string() });

/** What the file did to the project's submittals when it was read. */
export const FileCountsSchema = z.object({
  added: z.number().int().min(0),
  changed: z.number().int().min(0),
  removed: z.number().int().min(0),
});

/**
 * What confirming a WAITING file does, for the confirm dialog. Submittals are counted as on the dashboard (latest revisions
 * only); null for a file that was held before they were kept, then only the rows (every revision) are known.
 */
export const WaitingFileInfoSchema = z.object({
  /** Why it waits (one plain message per reason). */
  holds: z.array(SyncHoldSchema),
  /** Rows the file brings (every revision) and the submittals among them. */
  rows: z.number().int().min(0),
  submittals: z.number().int().min(0).nullable(),
  /** The old-format data of this log that is put aside; null when the log already uses the current template. */
  oldFormat: z
    .object({ rows: z.number().int().min(0), submittals: z.number().int().min(0).nullable() })
    .nullable(),
});

/** Row of the Files table. */
export const FileSummarySchema = z.object({
  id: IdSchema,
  fileName: z.string(),
  project: FileProjectSchema,
  logType: LogTypeSchema,
  /** UNIFIED = "Current template", LEGACY = "Old format". */
  format: UploadFormatSchema,
  origin: FileOriginSchema,
  /** Null for a SharePoint sync. */
  uploadedBy: FileUserSchema.nullable(),
  uploadedAt: IsoDateTimeSchema,
  /** "Last saved" time of the Excel file. */
  lastModifiedAt: IsoDateTimeSchema,
  status: FileStatusSchema,
  /** WAITING: what confirming it would do. Otherwise what its newest import did. */
  counts: FileCountsSchema,
  /** Rows of this file still waiting for an admin decision (decision PENDING). */
  rowsToReview: z.number().int().min(0),
  /** Only for REFUSED: why the file could not be read, in plain English. */
  refusedReason: z.string().nullable(),
  /** Only for WAITING: the run to Confirm / Reject with the existing sync-run routes (the hub acts on it directly). */
  waitingRunId: IdSchema.optional(),
  /** Only for WAITING: what confirming it does. */
  waiting: WaitingFileInfoSchema.optional(),
});

export const FileActionSchema = z.enum(['UNDO', 'REUSE', 'DELETE']);

export const ImportTriggerSchema = z.enum(['SCHEDULE', 'MANUAL', 'UPLOAD']);
export const ImportOutcomeSchema = z.enum(['IMPORTED', 'WAITING', 'REFUSED', 'UNDONE', 'FAILED']);

/** One time the file was read (replaces the "Sync runs" table). */
export const ImportHistoryEntrySchema = z.object({
  runId: IdSchema,
  at: IsoDateTimeSchema,
  /** Null for a scheduled SharePoint sync. */
  by: FileUserSchema.nullable(),
  trigger: ImportTriggerSchema,
  outcome: ImportOutcomeSchema,
  counts: FileCountsSchema,
});

/** GET /files/{fileId}. */
export const FileDetailSchema = FileSummarySchema.extend({
  /** The latest run of the file: use it with the existing confirm / reject routes when the status is WAITING. */
  latestRunId: IdSchema.nullable(),
  /** Why a WAITING file needs a decision (plain messages from the run's holds). */
  holds: z.array(SyncHoldSchema),
  fileWarnings: z.array(FileWarningSchema),
  /** Rows without a Submittal Ref. No. (always skipped, not reviewable). */
  skippedRows: z.number().int().min(0),
  history: z.array(ImportHistoryEntrySchema),
  /** The file's own Dashboard sheet against the app; null for an old-format or refused file, or one imported before this check. */
  dashboardCheck: DashboardCheckSchema.nullable(),
  /** Which actions are allowed now (a button is shown only when true). */
  allowed: z.object({ undo: z.boolean(), reuse: z.boolean(), delete: z.boolean() }),
});

/**
 * Preview of a file action: the exact consequence the confirm dialog shows. `allowed` false = the action itself would
 * answer 409 FILE_ACTION_NOT_ALLOWED with `reason`.
 */
export const FileActionPreviewSchema = z.object({
  action: FileActionSchema,
  allowed: z.boolean(),
  /** Plain-English reason when not allowed. */
  reason: z.string().nullable(),
  /** E.g. "The previous file X will be used again." or "Project i125 will have no Material submittals until you upload a file." */
  consequence: z.string(),
  /** The file that will be In use afterwards; null when none (the log becomes empty, or the action does not change it). */
  willUse: z.object({ id: IdSchema, fileName: z.string() }).nullable(),
  /** True when the project's log has no In use file afterwards: the dialog says so. */
  logBecomesEmpty: z.boolean(),
  /** Submittals that leave (undo, delete) or come back (reuse) the dashboard. */
  submittalsAffected: z.number().int().min(0),
  /**
   * DELETE only (0 for undo / reuse): what goes for good with the removed submittals, so the dialog can say exactly
   * what is lost: app comments, Technical Manager corrections (any state) and attachments.
   */
  commentsAffected: z.number().int().min(0),
  correctionsAffected: z.number().int().min(0),
  attachmentsAffected: z.number().int().min(0),
  /** True for DELETE: the file and its submittals go for good. */
  permanent: z.boolean(),
});

/** Answer of undo / reuse / delete. `file` is null after a delete. */
export const FileActionResultSchema = z.object({
  action: FileActionSchema,
  file: FileSummarySchema.nullable(),
  /** The file that is In use afterwards, when it changed. */
  nowInUse: FileSummarySchema.nullable(),
});

const FILES_SHAPE: QueryShape = {
  listKeys: ['status'],
  numberKeys: ['page', 'pageSize'],
  sortKey: 'sort',
};

/** GET /files: newest upload first. `from` / `to` filter the upload date (inclusive, UTC days). */
export const FileListQuerySchema = z.strictObject({
  projectId: IdSchema.optional(),
  logType: LogTypeSchema.optional(),
  status: z.array(FileStatusSchema).optional(),
  uploadedBy: IdSchema.optional(),
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  ...PageParamsSchema.shape,
});

export const FilePageSchema = pageOf(FileSummarySchema);

export const fileQueryToParams = (q: FileListQuery) => queryToParams(q, FILES_SHAPE);
export const fileQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, FILES_SHAPE, FileListQuerySchema);

// ---------------------------------------------------------------- Rows to review (D33)

export const ReviewDecisionSchema = z.enum(['PENDING', 'ACCEPTED', 'REJECTED']);

/** An incomplete row held for review. A row without a Ref is never here (it stays in the skipped list). */
export const ReviewRowSchema = z.object({
  id: IdSchema,
  fileId: IdSchema,
  project: FileProjectSchema,
  logType: LogTypeSchema,
  sheet: z.string(),
  /** Excel row number. */
  rowNumber: z.number().int().min(1),
  ref: z.string().min(1),
  rev: z.string().nullable(),
  /** Plain names of what is missing or unreadable ("Rev", "Category", "Submitted date"...). */
  missing: z.array(z.string()),
  decision: ReviewDecisionSchema,
  decidedBy: FileUserSchema.nullable(),
  decidedAt: IsoDateTimeSchema.nullable(),
});

export const ReviewCountsSchema = z.object({
  pending: z.number().int().min(0),
  accepted: z.number().int().min(0),
  rejected: z.number().int().min(0),
});

/** A page of review rows; `counts` cover the whole filter (ignoring `decision`), for the badges and tabs. */
export const ReviewRowPageSchema = pageOf(ReviewRowSchema).extend({ counts: ReviewCountsSchema });

const REVIEW_SHAPE: QueryShape = {
  listKeys: ['decision'],
  numberKeys: ['page', 'pageSize'],
  sortKey: 'sort',
};

/** GET /files/{fileId}/review-rows (fileId and projectId are implied) and GET /review-rows (all files). */
export const ReviewRowListQuerySchema = z.strictObject({
  projectId: IdSchema.optional(),
  fileId: IdSchema.optional(),
  logType: LogTypeSchema.optional(),
  decision: z.array(ReviewDecisionSchema).optional(),
  ...PageParamsSchema.shape,
});

export const reviewRowQueryToParams = (q: ReviewRowListQuery) => queryToParams(q, REVIEW_SHAPE);
export const reviewRowQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, REVIEW_SHAPE, ReviewRowListQuerySchema);

/**
 * POST /review-rows/decisions: accept or reject the given rows, or every PENDING row of a file (`fileId`, for
 * "Accept all" / "Reject all"). Exactly one of `ids` and `fileId`. A decision can be changed later.
 */
export const ReviewDecisionRequestSchema = z
  .strictObject({
    decision: z.enum(['ACCEPTED', 'REJECTED']),
    ids: IdListSchema.min(1).optional(),
    fileId: IdSchema.optional(),
  })
  .refine(
    (v) => (v.ids === undefined) !== (v.fileId === undefined),
    'Send ids or fileId, not both',
  );

export const ReviewDecisionResultSchema = z.object({ updated: z.number().int().min(0) });

// ---------------------------------------------------------------- Import hub (D35)

export type FileStatus = z.infer<typeof FileStatusSchema>;
export type FileOrigin = z.infer<typeof FileOriginSchema>;
export type FileProject = z.infer<typeof FileProjectSchema>;
export type FileUser = z.infer<typeof FileUserSchema>;
export type FileCounts = z.infer<typeof FileCountsSchema>;
export type WaitingFileInfo = z.infer<typeof WaitingFileInfoSchema>;
export type FileSummary = z.infer<typeof FileSummarySchema>;
export type FileAction = z.infer<typeof FileActionSchema>;
export type ImportTrigger = z.infer<typeof ImportTriggerSchema>;
export type ImportOutcome = z.infer<typeof ImportOutcomeSchema>;
export type ImportHistoryEntry = z.infer<typeof ImportHistoryEntrySchema>;
export type FileDetail = z.infer<typeof FileDetailSchema>;
export type FileActionPreview = z.infer<typeof FileActionPreviewSchema>;
export type FileActionResult = z.infer<typeof FileActionResultSchema>;
export type FileListQuery = z.infer<typeof FileListQuerySchema>;
export type FilePage = z.infer<typeof FilePageSchema>;
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;
export type ReviewRow = z.infer<typeof ReviewRowSchema>;
export type ReviewCounts = z.infer<typeof ReviewCountsSchema>;
export type ReviewRowPage = z.infer<typeof ReviewRowPageSchema>;
export type ReviewRowListQuery = z.infer<typeof ReviewRowListQuerySchema>;
export type ReviewDecisionRequest = z.infer<typeof ReviewDecisionRequestSchema>;
export type ReviewDecisionResult = z.infer<typeof ReviewDecisionResultSchema>;
