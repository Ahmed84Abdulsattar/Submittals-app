import { z } from 'zod';
import { LegacyLogTypeSchema } from './enums';

/**
 * Generic legacy import for any project (D23, ADR-0011 amendment): an old-format log whose layout is not a registered
 * profile is not rejected. `POST /imports/analyse` detects the layout; when a required field is missing it answers
 * `MAPPING_REQUIRED` (import-flow.ts) with the sheets below and the fields to map, and `POST /imports/{uploadId}/commit`
 * takes the admin's `mapping`, saves it as the project's profile and imports the file. A mapping names the HEADER TEXT of
 * each field, not a column letter, so it keeps working when someone inserts a column.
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

export type DetectedHeader = z.infer<typeof DetectedHeaderSchema>;
export type DetectedSheet = z.infer<typeof DetectedSheetSchema>;
export type LegacyFieldInfo = z.infer<typeof LegacyFieldInfoSchema>;
