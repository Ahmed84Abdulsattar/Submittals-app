import { NO_DASHBOARD_VALUES, type DashboardValues, type IsoDate, type RowWarning } from '@innovo/domain';
import { ImportLimitError } from '../limits';
import { readWorkbook, type ReadWorkbook, type WorkbookInput } from '../sheet-reader';
import { readDashboard } from './dashboard-sheet';
import { checkHeaderRow, headerWarnings, selectProfile, sheetNamesOfProfile } from './file-checks';
import { DEFAULT_DISCIPLINES, defaultDisciplineWarnings, unresolvedDefaults, type Disciplines } from './disciplines';
import { BUILTIN_LISTS, readLists } from './lists';
import type { ReferenceLists } from './lists-types';
import type { HeaderMatch } from './match-headers';
import type { RowEnv } from './parse-rows';
import type { LogType, MappingProfile, UnifiedField } from './profile';
import { UNIFIED_PROFILES } from './profiles';
import { checkProjectHeader, readProjectHeader } from './project-header';
import { readLogRows, type ImportedRecord } from './read-log';
import type { ReviewRow } from './review';
import type { CheckEnv } from './row-checks';
import type { FileRejection, FileWarning, ProjectHeader, SkippedRow } from './types';

export type { ImportedRecord } from './read-log';

export interface UnifiedImportOptions {
  /** The app's current date; the file's own `=TODAY()` cell is ignored. Injected so tests are deterministic. */
  readonly reportDate: IsoDate;
  /** Upload / sync target: a different Project Code in C4 rejects the file (PROJECT_CODE_MISMATCH). */
  readonly expectedProjectCode?: string;
  /** Upload target log type; a file with the other log is rejected as SHEET_NOT_FOUND. */
  readonly expectedLogType?: LogType;
  /** Profiles to try; default = the unified v1 profiles. A new template version adds a profile here. */
  readonly profiles?: readonly MappingProfile[];
  /** Canonical disciplines with variants (reference data, ADR-0017); default = the unified-v1 seed. */
  readonly disciplines?: Disciplines;
}

export interface ImportSummary {
  /** Rows with a Submittal Ref. No. */
  readonly rowsRead: number;
  readonly rowsImported: number;
  readonly rowsSkipped: number;
  /** D33: rows held for review (they have a Ref but lack another mandatory value). */
  readonly rowsInReview: number;
  /** Consultant codes that needed normalising (`Code 2`, `e`, `3`, `W`...): info, not warnings. */
  readonly normalisedStatuses: number;
  readonly warningsByCode: Readonly<Record<string, number>>;
}

export interface UnifiedImportResult {
  readonly profile: { readonly id: string; readonly templateVersion: string; readonly logType: LogType } | null;
  /** The workbook's own name of the log sheet that was read (e.g. "As-Built Log" for the AB profile), or null when rejected early. */
  readonly sheet: string | null;
  readonly project: ProjectHeader | null;
  readonly records: readonly ImportedRecord[];
  readonly skipped: readonly SkippedRow[];
  readonly review: readonly ReviewRow[];
  readonly warnings: readonly RowWarning[];
  readonly fileWarnings: readonly FileWarning[];
  readonly rejection: FileRejection | null;
  /** Lists read from the workbook, or the built-in v1 lists when the sheet is missing. */
  readonly lists: ReferenceLists;
  /** Custom column headers found in the file, in column order. */
  readonly customHeaders: readonly string[];
  /** When the file was last saved (shown next to Overdue Days, which is read as-is). */
  readonly fileLastSaved: string | null;
  /** The totals Excel saved on its Dashboard sheet: only compared, never used as figures (ADR-0027). */
  readonly dashboard: DashboardValues;
  readonly summary: ImportSummary;
}

const EMPTY_SUMMARY: ImportSummary = { rowsRead: 0, rowsImported: 0, rowsSkipped: 0, rowsInReview: 0, normalisedStatuses: 0, warningsByCode: {} };

function rejected(rejection: FileRejection, extra: Partial<UnifiedImportResult> = {}): UnifiedImportResult {
  return {
    profile: null, sheet: null, project: null, records: [], skipped: [], review: [], warnings: [], fileWarnings: [], rejection,
    lists: BUILTIN_LISTS, customHeaders: [], fileLastSaved: null, dashboard: NO_DASHBOARD_VALUES, summary: EMPTY_SUMMARY, ...extra,
  };
}

function limitRejection(error: ImportLimitError): FileRejection {
  const code = error.code === 'FILE_TOO_LARGE' || error.code === 'ARCHIVE_LIMITS_EXCEEDED' ? 'TOO_LARGE' : error.code === 'NOT_XLSX' ? 'NOT_XLSX' : 'FILE_UNREADABLE';
  return { code, message: error.message };
}

function rowEnv(profile: MappingProfile, match: HeaderMatch, date1904: boolean): RowEnv {
  const columns = new Map<UnifiedField, number>(match.matched.map((m) => [m.field, m.column]));
  return { profile, columns, custom: match.custom, date1904 };
}

function countByCode(warnings: readonly RowWarning[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const w of warnings) counts[w.code] = (counts[w.code] ?? 0) + 1;
  return counts;
}

function open(input: WorkbookInput, profiles: readonly MappingProfile[]): ReadWorkbook | FileRejection {
  try {
    return readWorkbook(input, [...profiles.flatMap(sheetNamesOfProfile), ...profiles.map((p) => p.dashboard.sheet), 'Lists']);
  } catch (error) {
    if (error instanceof ImportLimitError) return limitRejection(error);
    return { code: 'FILE_UNREADABLE', message: 'The file could not be read' };
  }
}

/**
 * Imports one unified log workbook (docs/data/import-mapping.md): detect the profile, read the header cells, match the
 * headers, parse every row, and report. Pure: no DB, no network, never throws for bad data (a bad file is `rejection`).
 */
export function importUnified(input: WorkbookInput, options: UnifiedImportOptions): UnifiedImportResult {
  const profiles = options.profiles ?? UNIFIED_PROFILES;
  const workbook = open(input, profiles);
  if ('code' in workbook) return rejected(workbook);
  const selected = selectProfile(workbook, profiles);
  if ('rejection' in selected) return rejected(selected.rejection);
  const { profile } = selected;
  if (options.expectedLogType !== undefined && options.expectedLogType !== profile.logType) {
    return rejected({ code: 'SHEET_NOT_FOUND', message: `Expected a ${options.expectedLogType} log but the file is a ${profile.logType} log` });
  }
  const grid = workbook.grid(selected.sheet);
  if (!grid) return rejected({ code: 'SHEET_NOT_FOUND', message: `Sheet ${selected.sheet} could not be read` });
  const header = checkHeaderRow(grid, profile);
  if ('rejection' in header) return rejected(header.rejection);
  const project = readProjectHeader(grid, profile);
  const projectCheck = checkProjectHeader(grid, profile, project, options.expectedProjectCode);
  const info = { id: profile.id, templateVersion: profile.templateVersion, logType: profile.logType };
  if (projectCheck.rejection !== null) return rejected(projectCheck.rejection, { profile: info, sheet: selected.sheet, project });
  const fileLists = readLists(workbook.grid('Lists'));
  const lists = fileLists ?? BUILTIN_LISTS;
  const disciplines = options.disciplines ?? DEFAULT_DISCIPLINES;
  const fileWarnings = [...projectCheck.warnings, ...headerWarnings(header.match, profile), ...defaultDisciplineWarnings(lists, disciplines)];
  if (fileLists === null) fileWarnings.push({ code: 'LISTS_SHEET_MISSING', message: 'The Lists sheet is missing or unreadable; built-in lists are used' });
  const check: CheckEnv = {
    reportDate: options.reportDate, reviewDays: projectCheck.reviewDays, lists, disciplines, unresolvedDefaults: unresolvedDefaults(lists, disciplines),
  };
  const rows = readLogRows(grid, rowEnv(profile, header.match, workbook.date1904), check);
  const warnings = rows.records.flatMap((r) => r.warnings);
  return {
    profile: info, sheet: selected.sheet, project, records: rows.records, skipped: rows.skipped, review: rows.review, warnings, fileWarnings, rejection: null, lists,
    customHeaders: header.match.custom.map((c) => c.header), fileLastSaved: workbook.lastSaved,
    dashboard: readDashboard(workbook.grid(profile.dashboard.sheet), profile.dashboard),
    summary: {
      rowsRead: rows.records.length + rows.skipped.length + rows.review.length, rowsImported: rows.records.length,
      rowsSkipped: rows.skipped.length, rowsInReview: rows.review.length,
      normalisedStatuses: rows.normalised, warningsByCode: countByCode(warnings),
    },
  };
}
