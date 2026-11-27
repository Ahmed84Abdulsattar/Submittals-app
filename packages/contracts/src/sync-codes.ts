import { z } from 'zod';

/** Warning, skip, hold and rejection codes of the import pipeline (docs/data/import-mapping.md section 10). */

export const ROW_WARNING_CODES = [
  'UNKNOWN_STATUS',
  'INVALID_REV',
  'INVALID_DATE',
  'INVALID_NUMBER',
  'RETURNED_BEFORE_SUBMITTED',
  'FUTURE_DATE',
  'DUPLICATE_REF_REV',
  'UNKNOWN_CATEGORY',
  'UNKNOWN_MATERIAL_ITEM',
  'UNKNOWN_DISCIPLINE',
  'LOCATION_NOT_IN_LIST',
  'VALUE_NOT_IN_LIST',
  'OVERDUE_MISSING',
  'FORMULA_ERROR',
  'VALUE_TRUNCATED',
  'MIXED_DRAWING_STATUS',
  'MIXED_DRAWING_VALUES',
  'CORRECTION_CONFLICT',
] as const;
export const RowWarningCodeSchema = z.enum(ROW_WARNING_CODES);

export const FILE_WARNING_CODES = [
  'HEADER_ALIAS_USED',
  'DUPLICATE_HEADER',
  'OPTIONAL_COLUMN_MISSING',
  'CUSTOM_COLUMN_FOUND',
  'TOO_MANY_CUSTOM_COLUMNS',
  'LISTS_SHEET_MISSING',
  'HEADER_CELL_LABEL_MISMATCH',
  'PROJECT_CODE_PLACEHOLDER',
  'PROFILE_PARTIAL_MATCH',
  'LEGACY_FILE',
  'CATEGORY_NOT_TRACKED',
  'HELPER_COLUMNS_IGNORED',
  'LOG_TYPE_MISMATCH',
  /** A Lists Default Discipline no canonical discipline or variant matches; its rows count as Others (ADR-0017 A6). */
  'UNKNOWN_DEFAULT_DISCIPLINE',
] as const;
export const FileWarningCodeSchema = z.enum(FILE_WARNING_CODES);

/** Why a whole file is refused: nothing is imported and the last good data stays live. */
export const FILE_REJECT_CODES = [
  'NOT_XLSX',
  'TOO_LARGE',
  'FILE_UNREADABLE',
  'SHEET_NOT_FOUND',
  'HEADER_ROW_EMPTY',
  'PROFILE_NOT_RECOGNISED',
  'REQUIRED_COLUMN_MISSING',
  'PROJECT_CODE_MISSING',
  'PROJECT_CODE_MISMATCH',
  'REVIEW_DAYS_INVALID',
  'LEGACY_PROFILE_REQUIRED',
  'LEGACY_PROFILE_NOT_RECOGNISED',
  'LEGACY_MAPPING_INVALID',
] as const;
export const FileRejectCodeSchema = z.enum(FILE_REJECT_CODES);

export const SKIP_REASONS = [
  'MISSING_MANDATORY',
  'FORMULA_ERROR_IN_MANDATORY',
  'MEP_EXCLUDED',
] as const;
export const SkipReasonSchema = z.enum(SKIP_REASONS);

/** A parsed file that needs a user decision before it is applied (ADR-0008 A1, ADR-0011). */
export const HOLD_CODES = [
  'MANY_ROWS_REMOVED',
  'EMPTY_FILE_WOULD_REMOVE_ALL',
  'TOO_MANY_SKIPPED',
  'LEGACY_SWITCH',
] as const;
export const HoldCodeSchema = z.enum(HOLD_CODES);

export const SyncHoldSchema = z.object({
  code: HoldCodeSchema,
  message: z.string(),
  /** Only for `LEGACY_SWITCH`: how many legacy rows the confirmation retires. */
  legacyRowsToRetire: z.number().int().min(0).nullable(),
});

export type RowWarningCode = z.infer<typeof RowWarningCodeSchema>;
export type FileWarningCode = z.infer<typeof FileWarningCodeSchema>;
export type FileRejectCode = z.infer<typeof FileRejectCodeSchema>;
export type SkipReason = z.infer<typeof SkipReasonSchema>;
export type HoldCode = z.infer<typeof HoldCodeSchema>;
export type SyncHold = z.infer<typeof SyncHoldSchema>;
