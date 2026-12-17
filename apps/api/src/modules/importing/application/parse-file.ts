import type { DashboardValues, LogType, RowWarning } from '@innovo/domain';
import {
  customProfileId,
  importLegacyAuto,
  LEGACY_PROFILES,
  UNIFIED_PROFILES,
  importLegacy,
  importUnified,
  type FileRejection,
  type FileWarning,
  type LegacyMapping,
  type ImportedRecord,
  type ProjectHeader,
  type ReferenceLists,
  type ReviewRow,
  type SkippedRow,
} from '@innovo/importer';

/**
 * What either importer (unified or legacy) hands over, in one shape, so there is a single apply path. The importers
 * are pure: they read bytes and report; storing the result is the use case's job (docs/02 section 6).
 */
export interface ParsedFile {
  readonly source: 'UNIFIED' | 'LEGACY';
  readonly logType: LogType;
  readonly profileId: string | null;
  readonly templateVersion: string | null;
  readonly sheet: string;
  /** The header cells (unified files only). */
  readonly project: ProjectHeader | null;
  readonly records: readonly ImportedRecord[];
  /** Rows without a Submittal Ref. No.: always skipped. */
  readonly skipped: readonly SkippedRow[];
  /** D33: rows with a Ref but a missing mandatory value, held for review (unified and legacy; legacy SD combined per Ref + Rev). */
  readonly review: readonly ReviewRow[];
  readonly warnings: readonly RowWarning[];
  readonly fileWarnings: readonly FileWarning[];
  readonly rejection: FileRejection | null;
  readonly lists: ReferenceLists | null;
  /** When the file was last saved (from the workbook properties). */
  readonly fileLastSaved: string | null;
  /** The totals saved on the file's Dashboard sheet (ADR-0027); null for an old-format file, which has no such sheet. */
  readonly dashboard: DashboardValues | null;
  readonly normalisedStatuses: number;
  /** Legacy only: rows dropped as MEP. */
  readonly mepExcluded: number;
  /** The project name the file shows (unified: the header cell; legacy: "Project Name: …" above the table); null when none. */
  readonly projectName: string | null;
}

export interface UnifiedParseOptions {
  /** The app's today; the file's own `=TODAY()` cell is ignored. */
  readonly reportDate: string;
  /** Upload / sync target: a different Project Code in C4 rejects the file (PROJECT_CODE_MISMATCH). */
  readonly expectedProjectCode: string | null;
  readonly expectedLogType: LogType | null;
}

/** Reads a unified log (`SD Log` / `MS Log` / `AB Log`, tolerant sheet names) with the importer (docs/data/import-mapping.md). */
export function parseUnified(bytes: Uint8Array, options: UnifiedParseOptions): ParsedFile {
  const result = importUnified(bytes, {
    reportDate: options.reportDate,
    ...(options.expectedProjectCode === null ? {} : { expectedProjectCode: options.expectedProjectCode }),
    ...(options.expectedLogType === null ? {} : { expectedLogType: options.expectedLogType }),
  });
  const profile = UNIFIED_PROFILES.find((p) => p.id === result.profile?.id);
  return {
    source: 'UNIFIED',
    logType: result.profile?.logType ?? options.expectedLogType ?? 'SD',
    profileId: result.profile?.id ?? null,
    templateVersion: result.profile?.templateVersion ?? null,
    // The workbook's own sheet name (e.g. "As-Built Log"), so the sheet list and row references match the file.
    sheet: result.sheet ?? profile?.sheet ?? '',
    project: result.project,
    records: result.records,
    skipped: result.skipped,
    review: result.review,
    warnings: result.warnings,
    fileWarnings: result.fileWarnings,
    rejection: result.rejection,
    lists: result.lists,
    fileLastSaved: result.fileLastSaved,
    dashboard: result.dashboard,
    normalisedStatuses: result.summary.normalisedStatuses,
    mepExcluded: 0,
    projectName: result.project?.name ?? null,
  };
}

/** Reads an old-format log with a column mapping (saved, detected or confirmed) of any project (D23). */
export function parseLegacyMapping(bytes: Uint8Array, mapping: LegacyMapping, projectCode: string, sourceFileId: string): ParsedFile {
  const outcome = importLegacyAuto(bytes, { sourceFileId, projectCode, logType: mapping.logType, mapping });
  if (outcome.kind !== 'imported') {
    const rejection = outcome.kind === 'rejected' ? outcome.rejection : { code: 'LEGACY_MAPPING_INVALID' as const, message: 'The mapping does not fit the file' };
    return { ...EMPTY_LEGACY, logType: mapping.logType, sheet: mapping.sheet, rejection };
  }
  const { result } = outcome;
  return {
    ...EMPTY_LEGACY,
    logType: mapping.logType,
    profileId: customProfileId(projectCode, mapping.logType),
    sheet: mapping.sheet,
    records: result.records,
    skipped: result.skipped,
    review: result.review,
    warnings: result.warnings,
    fileWarnings: result.fileWarnings,
    mepExcluded: result.summary.mepExcluded,
    projectName: result.projectName,
  };
}

const EMPTY_LEGACY: ParsedFile = {
  source: 'LEGACY', logType: 'SD', profileId: null, templateVersion: null, sheet: '', project: null, records: [], skipped: [], review: [],
  warnings: [], fileWarnings: [], rejection: null, lists: null, fileLastSaved: null, dashboard: null, normalisedStatuses: 0, mepExcluded: 0, projectName: null,
};

/** Reads an old-format log with the legacy profile an admin chose (ADR-0011, docs/data/legacy-import-mapping.md). */
export function parseLegacy(bytes: Uint8Array, profileId: string, sourceFileId: string): ParsedFile {
  const result = importLegacy(bytes, { profileId, sourceFileId });
  const profile = LEGACY_PROFILES.find((p) => p.id === result.profile?.id);
  return {
    source: 'LEGACY',
    logType: result.profile?.logType ?? profile?.logType ?? 'SD',
    profileId: result.profile?.id ?? null,
    templateVersion: null,
    sheet: profile?.sheet ?? '',
    project: null,
    records: result.records,
    skipped: result.skipped,
    review: result.review,
    warnings: result.warnings,
    fileWarnings: result.fileWarnings,
    rejection: result.rejection,
    lists: null,
    fileLastSaved: null,
    dashboard: null,
    normalisedStatuses: 0,
    mepExcluded: result.summary.mepExcluded,
    projectName: result.projectName,
  };
}
