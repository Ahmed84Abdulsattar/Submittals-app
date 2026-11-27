import { z } from 'zod';
import { IdSchema, ShortTextSchema } from './common';
import { LegacyLogTypeSchema } from './enums';
import { SyncRunSchema } from './sync';

/**
 * Generic legacy import for any project (D23, ADR-0011 amendment): an old-format log whose layout is not a registered
 * profile is not rejected. The upload detects the layout. When every required field is found the file is imported with
 * the saved mapping profile (answer: the sync run). Otherwise nothing is read into the register and the upload answers
 * `MAPPING_REQUIRED` with what was detected; the admin completes the mapping and `POST .../legacy-mapping` saves it as the
 * project's profile and imports the stored upload. A mapping names the HEADER TEXT of each field, not a column letter, so
 * it keeps working when someone inserts a column. A file in which no sheet looks like a log is rejected (422
 * IMPORT_FILE_INVALID), not answered with MAPPING_REQUIRED.
 */

export const DetectedHeaderSchema = z.object({
  /** 1-based column number (A = 1). */
  column: z.number().int().min(1),
  /** Column letters for display: `A`, `B`... */
  letter: z.string(),
  /** The header cell text, whitespace normalised. */
  header: z.string(),
});

/** A sheet that looks like a log, with the importer's proposal for it. */
export const DetectedSheetSchema = z.object({
  name: z.string(),
  /** 1-based row of the headers; data starts on the next row. */
  headerRow: z.number().int().min(1),
  /** SD or MS as the headers suggest; null when they do not decide (the requested log type is used). */
  logType: LegacyLogTypeSchema.nullable(),
  headers: z.array(DetectedHeaderSchema),
  /** The importer's guess: field -> header text. Fields it could not match are absent. */
  proposed: z.record(z.string(), z.string()),
  /** Required fields still missing from `proposed`. */
  missing: z.array(z.string()),
  /**
   * The first 5 data rows under the header row as raw cell text, to preview what a mapping picks. Entry i of a row is
   * column i + 1 (`headers[].column - 1` indexes it); at most 20 columns, values trimmed and cut at 80 characters, `''`
   * for an empty cell.
   */
  sampleRows: z.array(z.array(z.string().max(80)).max(20)).max(5),
});

/** A field of the old logs the admin can assign a header to. */
export const LegacyFieldInfoSchema = z.object({
  field: z.string(),
  label: z.string(),
  /** Must be mapped before the import can run. */
  required: z.boolean(),
});

/** Answer of a legacy upload that needs the admin's mapping. Nothing was imported. */
export const LegacyMappingRequiredSchema = z.object({
  outcome: z.literal('MAPPING_REQUIRED'),
  /** Handle of the stored upload, sent back to `legacy-mapping`. Expires after 24 hours (then 404 NOT_FOUND). */
  uploadId: IdSchema,
  fileName: ShortTextSchema,
  logType: LegacyLogTypeSchema,
  /** The best sheet (the one to show first); the admin may confirm another of `sheets`. */
  sheet: z.string(),
  /** Every sheet that looks like a log, best first. At least one. */
  sheets: z.array(DetectedSheetSchema).min(1),
  /** The fields of this log type with their labels, to render one choice of header per field. */
  fields: z.array(LegacyFieldInfoSchema),
});

/** The legacy upload answers a sync run (202, imported) or the detection (200, mapping required). */
export const LegacyUploadResultSchema = z.union([LegacyMappingRequiredSchema, SyncRunSchema]);

/** POST /projects/{projectId}/legacy-mapping (admin, `legacy:import`): saves the mapping and imports the stored upload. */
export const ConfirmLegacyMappingSchema = z.strictObject({
  uploadId: IdSchema,
  logType: LegacyLogTypeSchema,
  sheet: z.string().min(1).max(200),
  headerRow: z.number().int().min(1).max(1000),
  /** field -> header text of `headerRow`. 400 VALIDATION_FAILED (rule LEGACY_MAPPING_INVALID) when a header is not in the row or a required field is missing. */
  columns: z
    .record(z.string().max(100), ShortTextSchema)
    .refine((c) => Object.keys(c).length > 0, 'Map at least one field'),
  replacesFileId: IdSchema.optional(),
});

export const isMappingRequired = (result: LegacyUploadResult): result is LegacyMappingRequired =>
  'outcome' in result && result.outcome === 'MAPPING_REQUIRED';

export type DetectedHeader = z.infer<typeof DetectedHeaderSchema>;
export type DetectedSheet = z.infer<typeof DetectedSheetSchema>;
export type LegacyFieldInfo = z.infer<typeof LegacyFieldInfoSchema>;
export type LegacyMappingRequired = z.infer<typeof LegacyMappingRequiredSchema>;
export type LegacyUploadResult = z.infer<typeof LegacyUploadResultSchema>;
export type ConfirmLegacyMapping = z.infer<typeof ConfirmLegacyMappingSchema>;
