import type { RowWarning } from '@innovo/domain';
import type { LogType, UnifiedField } from './profile';

export type { RowWarning, RowWarningCode } from '@innovo/domain';

export type FileWarningCode =
  | 'HEADER_ALIAS_USED' | 'DUPLICATE_HEADER' | 'OPTIONAL_COLUMN_MISSING' | 'CUSTOM_COLUMN_FOUND' | 'TOO_MANY_CUSTOM_COLUMNS'
  | 'LISTS_SHEET_MISSING' | 'HEADER_CELL_LABEL_MISMATCH' | 'PROJECT_CODE_PLACEHOLDER' | 'PROFILE_PARTIAL_MATCH'
  | 'LEGACY_FILE' | 'CATEGORY_NOT_TRACKED' | 'HELPER_COLUMNS_IGNORED' | 'LOG_TYPE_MISMATCH' | 'UNKNOWN_DEFAULT_DISCIPLINE';

export type RejectionCode =
  | 'NOT_XLSX' | 'TOO_LARGE' | 'FILE_UNREADABLE' | 'SHEET_NOT_FOUND' | 'HEADER_ROW_EMPTY' | 'PROFILE_NOT_RECOGNISED'
  | 'REQUIRED_COLUMN_MISSING' | 'PROJECT_CODE_MISSING' | 'PROJECT_CODE_MISMATCH' | 'REVIEW_DAYS_INVALID'
  | 'LEGACY_PROFILE_REQUIRED' | 'LEGACY_PROFILE_NOT_RECOGNISED' | 'LEGACY_MAPPING_INVALID';

export type SkipReason = 'MISSING_MANDATORY' | 'FORMULA_ERROR_IN_MANDATORY' | 'MEP_EXCLUDED';

export interface FileWarning {
  readonly code: FileWarningCode;
  readonly message: string;
  /** Header texts or field names the warning is about. */
  readonly names?: readonly string[];
}

export interface FileRejection {
  readonly code: RejectionCode;
  readonly message: string;
  readonly names?: readonly string[];
}

export interface SkippedRow {
  readonly row: number;
  readonly reason: SkipReason;
  /** Header texts of the missing / failing mandatory fields. */
  readonly fields: readonly string[];
  /** The row's Submittal Ref. No. when it has one. */
  readonly ref: string | null;
}

/** Typed value of one field of a row; dates are ISO `yyyy-mm-dd`. */
export type FieldValue = string | number | null;

export interface ParsedRow {
  readonly row: number;
  readonly logType: LogType;
  readonly values: Readonly<Partial<Record<UnifiedField, FieldValue>>>;
  /** Custom columns (header text -> value). */
  readonly custom: Readonly<Record<string, string>>;
  readonly warnings: readonly RowWarning[];
  /** True when the consultant code needed normalising (`Code 2`, `e`, `3`, `W`...). Counted, not a warning. */
  readonly statusNormalised: boolean;
  /** Overdue Days cell was blank or not a number in the file (needed for OVERDUE_MISSING). */
  readonly overdueEmpty: boolean;
}

export interface ReviewDays {
  readonly rev0: number;
  readonly resubmission: number;
}

export interface ProjectHeader {
  readonly name: string | null;
  readonly code: string | null;
  readonly client: string | null;
  readonly consultant: string | null;
  readonly mainContractor: string | null;
  readonly reviewDays: ReviewDays | null;
}
