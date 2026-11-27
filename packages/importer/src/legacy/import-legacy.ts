import type { RowWarning } from '@innovo/domain';
import { cellText } from '../cells';
import { ImportLimitError } from '../limits';
import { readWorkbook, type Grid, type ReadWorkbook, type WorkbookInput } from '../sheet-reader';
import { DEFAULT_DISCIPLINES, type Disciplines } from '../unified/disciplines';
import { withRowKeys } from '../unified/duplicates';
import { normaliseHeader } from '../unified/match-headers';
import type { LegacyLogType as LogType } from '../unified/profile';
import type { ImportedRecord } from '../unified/read-log';
import type { ReviewRow } from '../unified/review';
import type { FileRejection, FileWarning, SkippedRow } from '../unified/types';
import { REQUIRED_LEGACY_FIELDS, type LegacyField, type LegacyProfile } from './legacy-types';
import { LEGACY_PROFILES } from './profiles';
import { readLegacyRow, type LegacyEnv } from './read-legacy-row';
import { projectNameAbove } from './project-name';
import { splitForReview, type LegacySource } from './review-rows';

export interface LegacyImportOptions {
  /** The profile the admin chose. Never detected from the file (LEGACY_PROFILE_REQUIRED when absent / unknown). */
  readonly profileId: string | undefined;
  /** Identity of the uploaded file; part of the identity of legacy rows (ADR-0011 A1). */
  readonly sourceFileId: string;
  /** A profile built from a column mapping (generic import); wins over `profileId`. */
  readonly profile?: LegacyProfile;
  /** Canonical disciplines with variants (reference data, ADR-0017); default = the unified-v1 seed. */
  readonly disciplines?: Disciplines;
}

export interface LegacyImportSummary {
  /** Source rows turned into drawings / materials (before combining Shop Drawing rows). */
  readonly drawingRows: number;
  readonly rowsImported: number;
  /** Skipped rows (no Submittal Ref. No.), MEP excluded not included. */
  readonly rowsSkipped: number;
  /** D33: review rows (Shop Drawing rows combined per Ref + Rev) and the source rows behind them. */
  readonly rowsInReview: number;
  readonly reviewSourceRows: number;
  readonly mepExcluded: number;
  readonly warningsByCode: Readonly<Record<string, number>>;
}

export interface LegacyImportResult {
  readonly profile: { readonly id: string; readonly project: string; readonly logType: LogType } | null;
  readonly records: readonly ImportedRecord[];
  /** Skipped source rows (no Submittal Ref. No.), MEP_EXCLUDED included. */
  readonly skipped: readonly SkippedRow[];
  /** D33: rows with a Ref but without Date Submitted, held for review (not counted until accepted). */
  readonly review: readonly ReviewRow[];
  readonly warnings: readonly RowWarning[];
  readonly fileWarnings: readonly FileWarning[];
  readonly rejection: FileRejection | null;
  readonly summary: LegacyImportSummary;
  /** "Project Name: …" above the table of the log's sheet; null when absent or empty (the project keeps its code). */
  readonly projectName: string | null;
}

const EMPTY: LegacyImportSummary = { drawingRows: 0, rowsImported: 0, rowsSkipped: 0, rowsInReview: 0, reviewSourceRows: 0, mepExcluded: 0, warningsByCode: {} };

function rejected(rejection: FileRejection, profile: LegacyProfile | null = null): LegacyImportResult {
  const info = profile ? { id: profile.id, project: profile.project, logType: profile.logType } : null;
  return { profile: info, records: [], skipped: [], review: [], warnings: [], fileWarnings: [], rejection, summary: EMPTY, projectName: null };
}

/** Column letters ("A", "AB") to zero-based indexes; "G,P" is a list. */
function columnIndexes(letters: string): number[] {
  return letters.split(',').map((l) => [...l.trim()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1);
}

function columnMap(profile: LegacyProfile): Map<LegacyField, number[]> {
  const entries = Object.entries(profile.columns) as [LegacyField, string][];
  return new Map(entries.map(([field, letters]) => [field, columnIndexes(letters)]));
}

/** The required columns must carry the expected header text, else this is not the file the admin picked. */
function unrecognised(grid: Grid, profile: LegacyProfile, columns: Map<LegacyField, number[]>): string[] {
  const row = grid.rows[profile.headerRow - 1] ?? [];
  return REQUIRED_LEGACY_FIELDS.filter((field) => {
    const expected = profile.headers[field];
    const index = columns.get(field)?.[0];
    if (expected === undefined) return profile.generic !== true;
    if (index === undefined) return true;
    return normaliseHeader(cellText(row[index] ?? null) ?? '') !== normaliseHeader(expected);
  });
}

function open(input: WorkbookInput, profile: LegacyProfile): ReadWorkbook | FileRejection {
  try {
    return readWorkbook(input, [profile.sheet]);
  } catch (error) {
    if (error instanceof ImportLimitError) {
      const code = error.code === 'FILE_TOO_LARGE' || error.code === 'ARCHIVE_LIMITS_EXCEEDED' ? 'TOO_LARGE' : 'NOT_XLSX';
      return { code, message: error.message };
    }
    return { code: 'FILE_UNREADABLE', message: 'The file could not be read' };
  }
}

function fileWarnings(profile: LegacyProfile): FileWarning[] {
  const out: FileWarning[] = [{ code: 'LEGACY_FILE', message: 'Legacy log: all revisions are imported, MEP rows are excluded, overdue is calculated' }];
  if (!profile.categoryTracked && profile.columns.category === undefined) out.push({ code: 'CATEGORY_NOT_TRACKED', message: 'This log has no category / material item column' });
  if (profile.helperColumns) out.push({ code: 'HELPER_COLUMNS_IGNORED', message: 'Helper and summary columns right of the data are ignored' });
  return out;
}

interface Collected {
  /** Rows with a Ref, in file order (complete ones and those lacking a mandatory value). */
  readonly rows: LegacySource[];
  readonly skipped: SkippedRow[];
}

function collect(grid: Grid, env: LegacyEnv): Collected {
  const collected: Collected = { rows: [], skipped: [] };
  for (let r = env.profile.firstDataRow - 1; r < grid.rows.length; r++) {
    const result = readLegacyRow(env, grid.rows[r] ?? [], r + 1);
    if (result.kind === 'row') collected.rows.push({ data: result.data, warnings: result.warnings, missing: [] });
    else if (result.kind === 'review') collected.rows.push({ data: result.data, warnings: result.warnings, missing: result.missing });
    else if (result.kind === 'skipped') collected.skipped.push(result.skip);
  }
  return collected;
}

function countByCode(warnings: readonly RowWarning[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const w of warnings) counts[w.code] = (counts[w.code] ?? 0) + 1;
  return counts;
}

/**
 * Imports one legacy log with the profile the admin chose (ADR-0011, docs/data/legacy-import-mapping.md). All revisions are
 * imported, MEP rows are excluded, Shop Drawing rows are combined per Ref + Rev, overdue is calculated by the domain.
 * Pure: no DB, no network.
 */
export function importLegacy(input: WorkbookInput, options: LegacyImportOptions): LegacyImportResult {
  const profile = options.profile ?? LEGACY_PROFILES.find((p) => p.id === options.profileId);
  if (!profile) return rejected({ code: 'LEGACY_PROFILE_REQUIRED', message: 'Choose the legacy profile of this log before importing' });
  const workbook = open(input, profile);
  if ('code' in workbook) return rejected(workbook, profile);
  const grid = workbook.grid(profile.sheet);
  if (!grid) return rejected({ code: 'SHEET_NOT_FOUND', message: `Sheet "${profile.sheet}" not found` }, profile);
  const columns = columnMap(profile);
  const missing = unrecognised(grid, profile, columns);
  if (missing.length > 0) {
    const message = `The file does not look like ${profile.id}: header of ${missing.join(', ')} differs`;
    return rejected({ code: 'LEGACY_PROFILE_NOT_RECOGNISED', message, names: missing }, profile);
  }
  const disciplines = options.disciplines ?? DEFAULT_DISCIPLINES;
  const env: LegacyEnv = { profile, columns, date1904: workbook.date1904, sourceFileId: options.sourceFileId, disciplines };
  const collected = collect(grid, env);
  const split = splitForReview(profile, collected.rows);
  const records = withRowKeys(split.records);
  const { review } = split;
  const warnings = records.flatMap((r) => r.warnings);
  const mepExcluded = collected.skipped.filter((s) => s.reason === 'MEP_EXCLUDED').length;
  return {
    profile: { id: profile.id, project: profile.project, logType: profile.logType },
    records, skipped: collected.skipped, review, warnings, fileWarnings: fileWarnings(profile), rejection: null,
    projectName: projectNameAbove(grid, profile.headerRow),
    summary: {
      drawingRows: split.recordSourceRows, rowsImported: records.length, rowsSkipped: collected.skipped.length - mepExcluded,
      rowsInReview: review.length, reviewSourceRows: split.reviewSourceRows, mepExcluded, warningsByCode: countByCode(warnings),
    },
  };
}
