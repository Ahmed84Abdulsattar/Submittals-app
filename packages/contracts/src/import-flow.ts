import { z } from 'zod';
import { IdSchema, IsoDateTimeSchema, ShortTextSchema } from './common';
import { LegacyLogTypeSchema, LogTypeSchema } from './enums';
import { DetectedSheetSchema, LegacyFieldInfoSchema } from './legacy-mapping';
import { FileWarningSchema, SyncRunSchema } from './sync';
import { FileRejectCodeSchema, SkipReasonSchema } from './sync-codes';

/**
 * One-step import (D30): any .xlsx is analysed first (nothing is written), the user checks the result and edits the log
 * type / project, then `POST /imports/{uploadId}/commit` imports the stored upload. Replaces the separate unified and
 * legacy upload screens. The old upload endpoints keep working until the UI has moved.
 *
 * Analyse needs `sync:run`. An old-format file is analysed too, but only `legacy:import` (admin) may commit it (403 at commit).
 * An unknown project is created ACTIVE at commit when the caller is an admin (`projects:approve`); anyone else gets 403.
 */

export const UPLOAD_TTL_HOURS = 24;

export const UploadFormatSchema = z.enum(['UNIFIED', 'LEGACY']);

/** Why an analysed file is refused: a file rejection code, or the template placeholder project code. */
export const AnalysisRefusalCodeSchema = z.enum([
  ...FileRejectCodeSchema.options,
  'PROJECT_CODE_PLACEHOLDER',
]);

/** The project a file belongs to. `exists` false = the commit creates it. */
export const AnalysedProjectSchema = z.object({
  /** Project Code as in cell C4; legacy files have none, so this is null and the user types one. */
  code: z.string().nullable(),
  name: z.string().nullable(),
  exists: z.boolean(),
  projectId: IdSchema.nullable(),
});

/** A row the importer will not read (no Submittal Ref. No.), with where it is and why (the first 100 of `counts.skipped`). */
export const AnalysisSkippedRowSchema = z.object({
  sheet: z.string(),
  /** Excel row number. */
  row: z.number().int().min(1),
  ref: z.string().nullable(),
  reason: SkipReasonSchema,
  fields: z.array(z.string()),
});

/**
 * D33: a row with a Ref but without another mandatory value. After the commit it is on the file's Rows to review and is not
 * counted until an admin accepts it. Same place as a skipped row; `fields` = header texts of what is missing.
 */
export const AnalysisReviewRowSchema = z.object({
  sheet: z.string(),
  /** Excel row number (Shop Drawing old-format logs: the first drawing row of the Ref + Rev). */
  row: z.number().int().min(1),
  ref: z.string().min(1),
  fields: z.array(z.string()),
});

export const AnalysisCountsSchema = z.object({
  /** Rows that would be imported; `new`/`changed`/`unchanged`/`removed` compare them with the project's current rows (all new for a new project). */
  rows: z.number().int().min(0),
  new: z.number().int().min(0),
  changed: z.number().int().min(0),
  unchanged: z.number().int().min(0),
  removed: z.number().int().min(0),
  /** Rows without a Submittal Ref. No.: never imported. MEP rows are counted in `mepExcluded`, not here. */
  skipped: z.number().int().min(0),
  /** D33: rows held for review (not in `rows`, not counted until accepted). */
  toReview: z.number().int().min(0),
  warnings: z.number().int().min(0),
  mepExcluded: z.number().int().min(0),
});

const AnalysisBase = {
  /** Handle of the stored file for 24 hours (`expiresAt`); after that, or for an unknown or foreign id, the commit answers 410 UPLOAD_EXPIRED. */
  uploadId: IdSchema,
  expiresAt: IsoDateTimeSchema,
  fileName: ShortTextSchema,
};

/**
 * Why a readable file cannot be imported into the project it names, told before Import: the project is ARCHIVED, or this
 * project + log has switched to the unified file and old-format uploads are closed (ADR-0011). Same code and words as the
 * 409 the commit would answer. Only the project can change it, not the file (another Project Code typed at commit is not blocked).
 */
export const AnalysisBlockedReasonSchema = z.object({
  code: z.enum(['PROJECT_ARCHIVED', 'LEGACY_UPLOAD_REFUSED']),
  message: z.string().min(1),
});

/**
 * D39: a sheet of the workbook as the importer saw it, in workbook order. `rows` = rows holding at least one value (header
 * rows included; never more than the importer's per-sheet row limit). `used` = the importer read the log rows from it.
 */
export const WorkbookSheetSchema = z.object({
  name: z.string(),
  rows: z.number().int().min(0),
  used: z.boolean(),
});

/**
 * The uploaded file was saved in Excel BEFORE the file now in use for the same project + log. Informational: the commit does
 * not refuse it, the UI asks the person to choose the older file explicitly. Absent when a last-saved time is not known.
 */
export const OlderThanInUseSchema = z.object({
  fileSavedAt: IsoDateTimeSchema,
  inUseSavedAt: IsoDateTimeSchema,
  inUseFileName: ShortTextSchema,
});

/** The file reads cleanly (possibly with warnings / skipped rows): check and commit. */
export const AnalysisReadySchema = z.object({
  outcome: z.literal('READY'),
  ...AnalysisBase,
  format: UploadFormatSchema,
  logType: LogTypeSchema,
  project: AnalysedProjectSchema,
  counts: AnalysisCountsSchema,
  fileWarnings: z.array(FileWarningSchema),
  /** D39: every sheet of the workbook, in workbook order; exactly one is `used`. */
  sheets: z.array(WorkbookSheetSchema).min(1),
  /** At most 100 rows, in file order. */
  skippedRows: z.array(AnalysisSkippedRowSchema).max(100),
  /** D33: at most 100 of `counts.toReview`, in file order. */
  reviewRows: z.array(AnalysisReviewRowSchema).max(100),
  /** The caller may commit this analysis (a legacy file needs `legacy:import`; an unknown project needs `projects:approve`). */
  canCommit: z.boolean(),
  /** Set: the import would be refused for the project's state (canCommit is then false). The summary shows it and disables Import. */
  blockedReason: AnalysisBlockedReasonSchema.optional(),
  /** Set: an older version than the file in use (current-template files of an existing project). */
  olderThanInUse: OlderThanInUseSchema.optional(),
});

/** An old-format file whose columns are not recognised: complete the mapping, then commit with `mapping`. */
export const AnalysisMappingRequiredSchema = z.object({
  outcome: z.literal('MAPPING_REQUIRED'),
  ...AnalysisBase,
  format: z.literal('LEGACY'),
  logType: LegacyLogTypeSchema,
  /** A hint to prefill the form: the Project Code found in the file or its name, null when there is none (name is usually null). */
  project: AnalysedProjectSchema.nullable(),
  /** The best sheet; the user may pick another of `sheets`. */
  sheet: z.string(),
  sheets: z.array(DetectedSheetSchema).min(1),
  fields: z.array(LegacyFieldInfoSchema),
  canCommit: z.boolean(),
});

/** The file cannot be imported (nothing stored): the placeholder project code, a wrong file, a missing column... */
export const AnalysisRefusedSchema = z.object({
  outcome: z.literal('REFUSED'),
  fileName: ShortTextSchema,
  code: AnalysisRefusalCodeSchema,
  /** The human reason, shown as is: which cell, row or column is wrong ("Project Code ixxx in C4 is the template placeholder"). */
  message: z.string().trim().min(1),
  /** Whatever was read before the refusal (for the message), possibly null. */
  project: AnalysedProjectSchema.nullable(),
  logType: LogTypeSchema.nullable(),
});

export const UploadAnalysisSchema = z.discriminatedUnion('outcome', [
  AnalysisReadySchema,
  AnalysisMappingRequiredSchema,
  AnalysisRefusedSchema,
]);

/** Project Code as typed by the user: 1 to 40 characters, no spaces (the placeholder is refused at commit: 422 PROJECT_CODE_PLACEHOLDER). */
export const ImportProjectCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, 'Letters, digits, dot, dash and underscore only');

/** Column mapping of a legacy file (same meaning as ConfirmLegacyMapping); sent only after MAPPING_REQUIRED. */
export const ImportMappingSchema = z.strictObject({
  sheet: z.string().min(1).max(200),
  headerRow: z.number().int().min(1).max(1000),
  columns: z
    .record(z.string().max(100), ShortTextSchema)
    .refine((c) => Object.keys(c).length > 0, 'Map at least one field'),
});

/**
 * POST /imports/{uploadId}/commit. The edited log type / project win over what the analysis detected, with one exception
 * (decision D30): a current-template (UNIFIED) file belongs to the project of its cell C4, so a `projectCode` that
 * differs from C4 (any case) is refused: 422 IMPORT_FILE_INVALID with `errors[0].code` PROJECT_CODE_MISMATCH and the message
 * "This file belongs to project <C4> (cell C4). Upload it to that project or correct cell C4."; nothing is stored or created.
 * An old-format (LEGACY) file has no C4: the typed code wins. A refusal is a problem+json whose
 * `detail` is the human reason and whose `errors[0].code` names the rule (422 IMPORT_FILE_INVALID + the file rejection code,
 * 422 PROJECT_CODE_PLACEHOLDER, 409 CONFLICT + PROJECT_ARCHIVED / LEGACY_UPLOAD_REFUSED, 410 UPLOAD_EXPIRED...): never a bare
 * status. The UI shows `problemReason(problem).message`.
 */
export const CommitImportSchema = z.strictObject({
  logType: LogTypeSchema,
  /** UNIFIED: must equal cell C4 (else PROJECT_CODE_MISMATCH). LEGACY: the project the rows go to. */
  projectCode: ImportProjectCodeSchema,
  /** Required (400 VALIDATION_FAILED) when the project does not exist yet; ignored for an existing project. */
  projectName: z.string().trim().min(1).max(200).optional(),
  mapping: ImportMappingSchema.optional(),
  /** Legacy only: the older legacy file this one replaces. */
  replacesFileId: IdSchema.optional(),
});

/** POST /projects/{projectId}/sync-runs/{runId}/undo: the previous file's data is back. */
export const UndoImportResultSchema = z.object({
  /** The undone run, now `DISCARDED`. */
  run: SyncRunSchema,
  /** The file that is active again (the one the undone run had superseded); null when the log had no earlier file. */
  restoredFileId: IdSchema.nullable(),
});

export type UploadFormat = z.infer<typeof UploadFormatSchema>;
export type AnalysisRefusalCode = z.infer<typeof AnalysisRefusalCodeSchema>;
export type AnalysedProject = z.infer<typeof AnalysedProjectSchema>;
export type AnalysisSkippedRow = z.infer<typeof AnalysisSkippedRowSchema>;
export type AnalysisReviewRow = z.infer<typeof AnalysisReviewRowSchema>;
export type AnalysisCounts = z.infer<typeof AnalysisCountsSchema>;
export type AnalysisReady = z.infer<typeof AnalysisReadySchema>;
export type WorkbookSheet = z.infer<typeof WorkbookSheetSchema>;
export type AnalysisBlockedReason = z.infer<typeof AnalysisBlockedReasonSchema>;
export type OlderThanInUse = z.infer<typeof OlderThanInUseSchema>;
export type AnalysisMappingRequired = z.infer<typeof AnalysisMappingRequiredSchema>;
export type AnalysisRefused = z.infer<typeof AnalysisRefusedSchema>;
export type UploadAnalysis = z.infer<typeof UploadAnalysisSchema>;
export type ImportMapping = z.infer<typeof ImportMappingSchema>;
export type CommitImport = z.infer<typeof CommitImportSchema>;
export type UndoImportResult = z.infer<typeof UndoImportResultSchema>;
