import type {
  FileRejectCode,
  FileWarningCode,
  HoldCode,
  RowWarningCode,
  SkipReason,
  SyncRun,
  SyncRunStatus,
} from '@innovo/contracts';
import type { StatusTone } from '@innovo/ui';

/** Plain-language names of the import pipeline codes (docs/data/import-mapping.md section 10). */
export const rowWarningLabels: Record<RowWarningCode, string> = {
  UNKNOWN_STATUS: 'Unknown status',
  INVALID_REV: 'Invalid revision',
  INVALID_DATE: 'Invalid date',
  INVALID_NUMBER: 'Invalid number',
  RETURNED_BEFORE_SUBMITTED: 'Returned before submitted',
  FUTURE_DATE: 'Date in the future',
  DUPLICATE_REF_REV: 'Duplicate Ref. and Rev.',
  UNKNOWN_CATEGORY: 'Unknown category',
  UNKNOWN_MATERIAL_ITEM: 'Unknown material item',
  UNKNOWN_DISCIPLINE: 'Unknown discipline',
  LOCATION_NOT_IN_LIST: 'Location not in list',
  VALUE_NOT_IN_LIST: 'Value not in list',
  OVERDUE_MISSING: 'Overdue Days missing',
  FORMULA_ERROR: 'Formula error',
  VALUE_TRUNCATED: 'Value truncated',
  MIXED_DRAWING_STATUS: 'Drawings with different statuses',
  MIXED_DRAWING_VALUES: 'Drawings with different values',
  CORRECTION_CONFLICT: 'Correction conflict',
};

export const fileWarningLabels: Record<FileWarningCode, string> = {
  HEADER_ALIAS_USED: 'Header alias used',
  DUPLICATE_HEADER: 'Duplicate header',
  OPTIONAL_COLUMN_MISSING: 'Optional column missing',
  CUSTOM_COLUMN_FOUND: 'Custom column found',
  TOO_MANY_CUSTOM_COLUMNS: 'Too many custom columns',
  LISTS_SHEET_MISSING: 'Lists sheet missing',
  HEADER_CELL_LABEL_MISMATCH: 'Header cell label mismatch',
  PROJECT_CODE_PLACEHOLDER: 'Project Code is a placeholder',
  PROFILE_PARTIAL_MATCH: 'Template only partly matched',
  LEGACY_FILE: 'Legacy file',
  CATEGORY_NOT_TRACKED: 'Category not tracked',
  HELPER_COLUMNS_IGNORED: 'Helper columns ignored',
  LOG_TYPE_MISMATCH: 'The columns look like the other log type',
  UNKNOWN_DEFAULT_DISCIPLINE: 'Discipline not in the list',
};

/** Why a whole file is refused, in words an engineer can act on. */
export const fileRejectLabels: Record<FileRejectCode, string> = {
  NOT_XLSX: 'The file is not an .xlsx workbook.',
  TOO_LARGE: 'The file is larger than the upload limit.',
  FILE_UNREADABLE: 'The file could not be read. It may be damaged or password protected.',
  SHEET_NOT_FOUND: 'The log sheet was not found in the workbook.',
  HEADER_ROW_EMPTY: 'The header row is empty.',
  PROFILE_NOT_RECOGNISED: 'The columns do not match any known template version.',
  REQUIRED_COLUMN_MISSING: 'A required column is missing.',
  PROJECT_CODE_MISSING: 'The Project Code cell (C4) is empty.',
  PROJECT_CODE_MISMATCH: 'The Project Code in the file is not the one of this project.',
  REVIEW_DAYS_INVALID: 'The review days (I4 / I5) are missing or not valid.',
  LEGACY_MAPPING_INVALID: 'The column mapping does not fit the file: a header is not in the header row or a required field is missing.',
  LEGACY_PROFILE_REQUIRED: 'An old-format file needs a legacy profile.',
  LEGACY_PROFILE_NOT_RECOGNISED: 'The file does not match the chosen legacy profile.',
};

export const skipReasonLabels: Record<SkipReason, string> = {
  MISSING_MANDATORY: 'Mandatory field missing',
  FORMULA_ERROR_IN_MANDATORY: 'Formula error in a mandatory field',
  MEP_EXCLUDED: 'MEP row (excluded)',
};

export const holdLabels: Record<HoldCode, string> = {
  MANY_ROWS_REMOVED: 'Many rows would be removed',
  EMPTY_FILE_WOULD_REMOVE_ALL: 'The file is empty and would remove every row',
  TOO_MANY_SKIPPED: 'Too many rows were skipped',
  LEGACY_SWITCH: 'First file in the current template; the old-format log is put aside',
};

export const runStatusLabels: Record<SyncRunStatus, string> = {
  RUNNING: 'Running',
  SUCCEEDED: 'Succeeded',
  SUCCEEDED_WITH_WARNINGS: 'Succeeded with warnings',
  NEEDS_CONFIRMATION: 'Needs confirmation',
  REJECTED: 'File rejected',
  FAILED: 'Failed',
  DRY_RUN: 'Dry run',
  DISCARDED: 'Discarded',
};

export const runStatusTones: Record<SyncRunStatus, StatusTone> = {
  RUNNING: 'neutral',
  SUCCEEDED: 'approved',
  SUCCEEDED_WITH_WARNINGS: 'underReview',
  NEEDS_CONFIRMATION: 'underReview',
  REJECTED: 'rejected',
  FAILED: 'rejected',
  DRY_RUN: 'neutral',
  DISCARDED: 'neutral',
};

export const triggerLabels: Record<SyncRun['trigger'], string> = {
  SCHEDULE: 'Scheduled',
  MANUAL: 'Manual sync',
  UPLOAD: 'Upload',
};
