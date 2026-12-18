import type { FileRejectCode, FileWarningCode } from '@innovo/contracts';

/** Plain-language names of the import pipeline codes (docs/data/import-mapping.md section 10). */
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
