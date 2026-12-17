import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, PageParamsSchema, pageOf, listOf } from './common';
import { LegacyLogTypeSchema, LogTypeSchema, RowSourceSchema } from './enums';
import { queryFromParams, queryToParams, type QueryShape } from './query-string';
import {
  FileRejectCodeSchema,
  FileWarningCodeSchema,
  RowWarningCodeSchema,
  SkipReasonSchema,
  SyncHoldSchema,
} from './sync-codes';

export * from './sync-codes';

export const SourceFileStatusSchema = z.enum([
  'PENDING',
  'ACTIVE',
  'REJECTED',
  'SUPERSEDED',
  'MISSING',
]);
export const SourceFileOriginSchema = z.enum(['SHAREPOINT', 'UPLOAD', 'LEGACY_UPLOAD']);

/** One log file the app knows: the current unified file per log type, plus any number of legacy files. */
export const SourceFileRefSchema = z.object({
  id: IdSchema,
  projectId: IdSchema.nullable(),
  logType: LogTypeSchema,
  source: RowSourceSchema,
  origin: SourceFileOriginSchema,
  sharepointItemId: z.string().nullable(),
  eTag: z.string().nullable(),
  path: z.string(),
  fileName: z.string(),
  /** "Last saved" time of the file; shown next to Overdue figures (docs/05 section 4.6). */
  lastModified: IsoDateTimeSchema,
  templateVersion: z.string().nullable(),
  /** Mapping profile that read the file (`unified-sd`, `legacy-i128-sd-v1`...). */
  profileId: z.string().nullable(),
  status: SourceFileStatusSchema,
  lastSyncRunId: IdSchema.nullable(),
});

export const SyncCountsSchema = z.object({
  rows: z.number().int().min(0),
  new: z.number().int().min(0),
  changed: z.number().int().min(0),
  unchanged: z.number().int().min(0),
  removed: z.number().int().min(0),
  warnings: z.number().int().min(0),
  skipped: z.number().int().min(0),
  correctionsResolved: z.number().int().min(0),
  correctionsInConflict: z.number().int().min(0),
  mepExcluded: z.number().int().min(0),
  normalisedStatuses: z.number().int().min(0),
  skippedByReason: z.partialRecord(SkipReasonSchema, z.number().int().min(0)),
  /** Submittals the file holds, counted as on the dashboard (latest revisions only). Absent on runs read before this was kept. */
  submittals: z.number().int().min(0).optional(),
  /** Only when the project's log ran on old-format data: its submittals (latest revisions), which the file puts aside. */
  oldFormatSubmittals: z.number().int().min(0).optional(),
});

export const SyncRunStatusSchema = z.enum([
  'RUNNING',
  'SUCCEEDED',
  'SUCCEEDED_WITH_WARNINGS',
  'NEEDS_CONFIRMATION',
  'REJECTED',
  'FAILED',
  'DRY_RUN',
  'DISCARDED',
]);

export const FileWarningSchema = z.object({
  code: FileWarningCodeSchema,
  message: z.string(),
});

export const RejectReasonSchema = z.object({ code: FileRejectCodeSchema, message: z.string() });

export const SyncRunSchema = z.object({
  id: IdSchema,
  trigger: z.enum(['SCHEDULE', 'MANUAL', 'UPLOAD']),
  fileId: IdSchema,
  projectId: IdSchema.nullable(),
  logType: LogTypeSchema,
  source: RowSourceSchema,
  dryRun: z.boolean(),
  startedAt: IsoDateTimeSchema,
  finishedAt: IsoDateTimeSchema.nullable(),
  status: SyncRunStatusSchema,
  counts: SyncCountsSchema,
  rejectReason: RejectReasonSchema.nullable(),
  holds: z.array(SyncHoldSchema),
  fileWarnings: z.array(FileWarningSchema),
  /** Set when this run created the project (unknown Project Code): it starts PENDING, visible to admins only. */
  createdProject: z.boolean(),
});

/** `details` is set for CORRECTION_CONFLICT: `{ recordKey, field, excelOld, excelNew, correctionValue }`. */
export const RowWarningSchema = z.object({
  id: IdSchema,
  syncRunId: IdSchema,
  fileId: IdSchema,
  logType: LogTypeSchema,
  /** Excel row number. */
  row: z.number().int().min(1),
  code: RowWarningCodeSchema,
  field: z.string().nullable(),
  message: z.string(),
  details: z.record(z.string(), z.union([z.string(), z.number()]).nullable()).nullable(),
});

export const SkippedRowSchema = z.object({
  syncRunId: IdSchema,
  fileId: IdSchema,
  sheet: z.string(),
  row: z.number().int().min(1),
  ref: z.string().nullable(),
  reason: SkipReasonSchema,
  fields: z.array(z.string()),
});

export const SourceFileListSchema = listOf(SourceFileRefSchema);
export const SyncRunPageSchema = pageOf(SyncRunSchema);
export const RowWarningPageSchema = pageOf(RowWarningSchema);
export const SkippedRowPageSchema = pageOf(SkippedRowSchema);

/** POST /projects/{projectId}/sync: re-read the SharePoint file(s); every log type (SD, MS, AB) when `logType` is omitted. */
export const TriggerSyncSchema = z.strictObject({ logType: LogTypeSchema.optional() });

/** Query of the upload routes (`POST .../source-files/upload`, `.../legacy-files`): `dryRun=true` reports only. */
export const UploadQuerySchema = z.strictObject({ dryRun: z.boolean().optional() });

export function uploadQueryToParams(query: UploadQuery): URLSearchParams {
  return new URLSearchParams(query.dryRun === true ? { dryRun: 'true' } : {});
}

/** Parses the upload query: `dryRun` is `true` or absent; anything else is a 400. */
export function uploadQueryFromParams(params: URLSearchParams) {
  const raw = params.get('dryRun');
  return UploadQuerySchema.safeParse(raw === null ? {} : { dryRun: raw === 'true' ? true : raw });
}

/** Non-file fields of POST .../source-files/upload (multipart): the log type, detected from the sheet when omitted. */
export const UnifiedUploadFieldsSchema = z.strictObject({ logType: LogTypeSchema.optional() });

/**
 * Non-file fields of POST /projects/{projectId}/legacy-files (multipart). With `profileId` the file is read with that
 * profile (ADR-0011). Without it the API recognises the project's saved or a built-in layout, or answers MAPPING_REQUIRED
 * (see legacy-mapping.ts) and imports nothing.
 */
export const LegacyUploadFieldsSchema = z.strictObject({
  /** SD or MS: there is no old-format As Built log (D41). */
  logType: LegacyLogTypeSchema,
  profileId: z.string().min(1).max(100).optional(),
  replacesFileId: IdSchema.optional(),
});

export const SyncRunListQuerySchema = z.strictObject({
  fileId: IdSchema.optional(),
  status: z.array(SyncRunStatusSchema).optional(),
  ...PageParamsSchema.shape,
});

export const RowWarningListQuerySchema = z.strictObject({
  syncRunId: IdSchema.optional(),
  logType: LogTypeSchema.optional(),
  code: z.array(RowWarningCodeSchema).optional(),
  ...PageParamsSchema.shape,
});

export const SkippedRowListQuerySchema = z.strictObject({
  reason: z.array(SkipReasonSchema).optional(),
  ...PageParamsSchema.shape,
});

const SYNC_SHAPE: QueryShape = {
  listKeys: ['status', 'code', 'reason'],
  numberKeys: ['page', 'pageSize'],
  sortKey: 'sort',
};

export const syncRunQueryToParams = (q: SyncRunListQuery) => queryToParams(q, SYNC_SHAPE);
export const syncRunQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, SYNC_SHAPE, SyncRunListQuerySchema);
export const rowWarningQueryToParams = (q: RowWarningListQuery) => queryToParams(q, SYNC_SHAPE);
export const rowWarningQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, SYNC_SHAPE, RowWarningListQuerySchema);
export const skippedRowQueryToParams = (q: SkippedRowListQuery) => queryToParams(q, SYNC_SHAPE);
export const skippedRowQueryFromParams = (p: URLSearchParams) =>
  queryFromParams(p, SYNC_SHAPE, SkippedRowListQuerySchema);

export type SourceFileRef = z.infer<typeof SourceFileRefSchema>;
export type SourceFileList = z.infer<typeof SourceFileListSchema>;
export type SyncCounts = z.infer<typeof SyncCountsSchema>;
export type SyncRunStatus = z.infer<typeof SyncRunStatusSchema>;
export type SyncRun = z.infer<typeof SyncRunSchema>;
export type SyncRunPage = z.infer<typeof SyncRunPageSchema>;
export type RowWarning = z.infer<typeof RowWarningSchema>;
export type RowWarningPage = z.infer<typeof RowWarningPageSchema>;
export type SkippedRow = z.infer<typeof SkippedRowSchema>;
export type SkippedRowPage = z.infer<typeof SkippedRowPageSchema>;
export type FileWarning = z.infer<typeof FileWarningSchema>;
export type TriggerSync = z.infer<typeof TriggerSyncSchema>;
export type LegacyUploadFields = z.infer<typeof LegacyUploadFieldsSchema>;
export type SyncRunListQuery = z.infer<typeof SyncRunListQuerySchema>;
export type RowWarningListQuery = z.infer<typeof RowWarningListQuerySchema>;
export type SkippedRowListQuery = z.infer<typeof SkippedRowListQuerySchema>;

export type UploadQuery = z.infer<typeof UploadQuerySchema>;
export type UnifiedUploadFields = z.infer<typeof UnifiedUploadFieldsSchema>;
