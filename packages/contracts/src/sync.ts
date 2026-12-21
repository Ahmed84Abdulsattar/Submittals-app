import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, listOf } from './common';
import { LogTypeSchema, RowSourceSchema } from './enums';
import {
  FileRejectCodeSchema,
  FileWarningCodeSchema,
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
  /** Set when this run created the project (unknown Project Code): ACTIVE at once, without members (admins add them). */
  createdProject: z.boolean(),
});

export const SourceFileListSchema = listOf(SourceFileRefSchema);

export type SourceFileRef = z.infer<typeof SourceFileRefSchema>;
export type SourceFileList = z.infer<typeof SourceFileListSchema>;
export type SyncCounts = z.infer<typeof SyncCountsSchema>;
export type SyncRunStatus = z.infer<typeof SyncRunStatusSchema>;
export type SyncRun = z.infer<typeof SyncRunSchema>;
export type FileWarning = z.infer<typeof FileWarningSchema>;
