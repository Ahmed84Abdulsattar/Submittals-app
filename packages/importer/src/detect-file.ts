import { readWorkbook, type WorkbookInput } from './sheet-reader';
import { importLegacy } from './legacy/import-legacy';
import { LEGACY_PROFILES } from './legacy/profiles';
import { detectSheet } from './legacy/generic/detect';
import { codeInFile, complete, detectLegacy, openAll, tied, type LegacyDetection } from './legacy/generic/import-generic';
import { ImportLimitError } from './limits';
import { logSheetOf } from './unified/file-checks';
import type { LegacyLogType, LogType } from './unified/profile';
import { UNIFIED_PROFILES } from './unified/profiles';
import type { FileRejection } from './unified/types';

/** Where the legacy project code was found. */
export type CodeSource = 'FILE' | 'FILE_NAME' | 'PROFILE';

/**
 * What kind of log a workbook is, decided from its content (D30): never from a default, never from a form field.
 * UNIFIED = the template's log sheet; LEGACY = an old-format log (a registered profile, or the detected layout).
 */
export type FileDetection =
  | { readonly kind: 'UNIFIED'; readonly logType: LogType }
  | {
      readonly kind: 'LEGACY';
      /** Never AB: there is no old-format As Built log (D41). */
      readonly logType: LegacyLogType;
      /** Cleaned project code (quotes and spaces removed), or null when the file says none. */
      readonly projectCode: string | null;
      readonly codeSource: CodeSource | null;
      /** A registered per-project profile reads the file (docs/data/legacy-import-mapping.md). */
      readonly profileId: string | null;
      /** The detected layout (null for a registered profile). */
      readonly detection: LegacyDetection | null;
      /** False when the columns do not tell SD from MS: `logType` is then only a proposal (SD) the user confirms or changes. */
      readonly logTypeDetected: boolean;
      /**
       * True when every required column was recognised without a tie and the log type was detected: the file can be read without
       * the admin's mapping. An undecided log type is never read silently: the mapping step asks for it (D30, the type is editable).
       */
      readonly ready: boolean;
    }
  | { readonly kind: 'REFUSED'; readonly rejection: FileRejection };

/** A project code in a file name such as `i121_SD_Log.xlsx`, `MS i121 rev3.xlsx` (letter i + 2 to 4 digits). */
const CODE_IN_NAME = /(?<![A-Za-z0-9])i\d{2,4}(?![A-Za-z0-9])/i;

export function projectCodeInFileName(fileName: string): string | null {
  const base = fileName.replace(/\.[^.\\/]+$/, '');
  return CODE_IN_NAME.exec(base)?.[0] ?? null;
}

/** A cell saved as `"i121"` or `i121 ` is still the code. */
const cleanCode = (value: string | null): string | null => {
  const cleaned = value?.trim().replace(/^["'‘’“”]+|["'‘’“”]+$/g, '').trim();
  return cleaned === undefined || cleaned === '' ? null : cleaned;
};

/** The log type proposed when the columns fit both logs (the same default the import dialog starts from). */
const UNDECIDED_PROPOSAL: LegacyLogType = 'SD';

const refused = (code: FileRejection['code'], message: string): FileDetection => ({ kind: 'REFUSED', rejection: { code, message } });

function sheetNamesOf(input: WorkbookInput): readonly string[] | FileRejection {
  try {
    return readWorkbook(input, []).sheetNames;
  } catch (error) {
    if (error instanceof ImportLimitError) {
      const code = error.code === 'FILE_TOO_LARGE' || error.code === 'ARCHIVE_LIMITS_EXCEEDED' ? 'TOO_LARGE' : 'NOT_XLSX';
      return { code, message: error.message };
    }
    return { code: 'FILE_UNREADABLE', message: 'The file could not be read' };
  }
}

const registeredProfile = (input: WorkbookInput) =>
  LEGACY_PROFILES.find((p) => importLegacy(input, { profileId: p.id, sourceFileId: 'probe' }).rejection === null) ?? null;

function detectGeneric(input: WorkbookInput, fileName: string): FileDetection {
  const workbook = openAll(input);
  if ('code' in workbook) return { kind: 'REFUSED', rejection: workbook };
  const found = workbook.sheetNames.flatMap((name) => {
    const grid = workbook.grid(name);
    const sheet = grid === undefined ? null : detectSheet(grid, null);
    return sheet === null ? [] : [sheet];
  });
  found.sort((a, b) => Number(complete(b)) - Number(complete(a)) || b.score - a.score);
  const best = found[0];
  if (best === undefined) {
    return refused('LEGACY_PROFILE_NOT_RECOGNISED', 'No sheet of the file looks like a Shop Drawing or Material log (no header row with a Submittal Ref. was found).');
  }
  // Headers such as Ref / Rev / Date / Subject / Status fit both logs: propose SD and let the user decide (never refuse).
  const logType = best.logType ?? UNDECIDED_PROPOSAL;
  const detection = detectLegacy(workbook, logType);
  const named = cleanCode(codeInFile(workbook));
  const fromName = cleanCode(projectCodeInFileName(fileName));
  const projectCode = named ?? fromName;
  const top = detection.sheets[0];
  return {
    kind: 'LEGACY',
    logType,
    projectCode,
    codeSource: named !== null ? 'FILE' : fromName !== null ? 'FILE_NAME' : null,
    profileId: null,
    detection,
    logTypeDetected: best.logType !== null,
    ready: best.logType !== null && top !== undefined && complete(top) && !tied(detection.sheets),
  };
}

/**
 * Decides what a workbook is: a unified log (its `SD Log` / `MS Log` / `AB Log` sheet, tolerant names), an old-format log of a registered project, or an
 * old-format log read by detecting its layout. Pure and cheap: it reads no rows.
 */
export function detectFile(input: WorkbookInput, fileName: string): FileDetection {
  const names = sheetNamesOf(input);
  if (!Array.isArray(names)) return { kind: 'REFUSED', rejection: names as FileRejection };
  const unified = UNIFIED_PROFILES.filter((p) => logSheetOf(names as readonly string[], p) !== null);
  const [only] = unified;
  if (unified.length > 1) return refused('SHEET_NOT_FOUND', `The workbook has more than one log sheet (${unified.map((p) => p.sheet).join(', ')}); upload one log per file`);
  if (only !== undefined) return { kind: 'UNIFIED', logType: only.logType };
  const known = registeredProfile(input);
  if (known !== null) {
    return { kind: 'LEGACY', logType: known.logType, projectCode: known.project, codeSource: 'PROFILE', profileId: known.id, detection: null, logTypeDetected: true, ready: true };
  }
  return detectGeneric(input, fileName);
}
