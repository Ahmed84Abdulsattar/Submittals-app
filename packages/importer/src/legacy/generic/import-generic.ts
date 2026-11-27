import { sameProjectCode } from '@innovo/domain';
import { cellText } from '../../cells';
import { ImportLimitError } from '../../limits';
import type { Disciplines } from '../../unified/disciplines';
import { normaliseHeader } from '../../unified/match-headers';
import { readWorkbook, type Grid, type ReadWorkbook, type WorkbookInput } from '../../sheet-reader';
import type { LegacyLogType as LogType } from '../../unified/profile';
import type { FileRejection } from '../../unified/types';
import { importLegacy, type LegacyImportResult } from '../import-legacy';
import type { LegacyField } from '../legacy-types';
import { detectSheet, type DetectedSheet } from './detect';
import { profileFromMapping, proposedMapping, type LegacyMapping } from './mapping';
import { CORE_REQUIRED, DESCRIPTOR_ANY_OF } from './synonyms';

export interface LegacyDetection {
  readonly logType: LogType;
  /** Every sheet that looks like a log, best first. */
  readonly sheets: readonly DetectedSheet[];
  /** The proposal for the best sheet (what the admin edits and confirms), or null when no sheet looks like a log. */
  readonly proposed: LegacyMapping | null;
  /** Required fields the best sheet lacks. */
  readonly missing: readonly LegacyField[];
}

export interface LegacyAutoOptions {
  readonly sourceFileId: string;
  /** Project Code: the saved mapping profile is named after it. */
  readonly projectCode: string;
  readonly logType: LogType;
  /** The admin's confirmed mapping; when absent the layout is detected. */
  readonly mapping: LegacyMapping | null;
  /** Canonical disciplines with variants (reference data, ADR-0017); default = the unified-v1 seed. */
  readonly disciplines?: Disciplines;
}

export type LegacyAutoResult =
  | { readonly kind: 'imported'; readonly result: LegacyImportResult; readonly mapping: LegacyMapping; readonly detected: boolean }
  | { readonly kind: 'mapping-required'; readonly detection: LegacyDetection }
  | { readonly kind: 'rejected'; readonly rejection: FileRejection };

export function openAll(input: WorkbookInput): ReadWorkbook | FileRejection {
  try {
    const names = readWorkbook(input, []).sheetNames;
    return readWorkbook(input, names);
  } catch (error) {
    if (error instanceof ImportLimitError) {
      const code = error.code === 'FILE_TOO_LARGE' || error.code === 'ARCHIVE_LIMITS_EXCEEDED' ? 'TOO_LARGE' : 'NOT_XLSX';
      return { code, message: error.message };
    }
    return { code: 'FILE_UNREADABLE', message: 'The file could not be read' };
  }
}

export const complete = (sheet: DetectedSheet): boolean => sheet.missing.length === 0 && sheet.logType !== null;

const CODE_LABELS = new Set(['project code', 'project no', 'project number', 'project id']);

/** A project code written in the file's first rows next to a label such as "Project Code", when there is one. */
export function codeInFile(workbook: ReadWorkbook): string | null {
  for (const name of workbook.sheetNames) {
    const rows = workbook.grid(name)?.rows.slice(0, 12) ?? [];
    for (const cells of rows) {
      const at = cells.findIndex((c) => CODE_LABELS.has(normaliseHeader(cellText(c) ?? '')));
      const value = at < 0 ? null : cells.slice(at + 1).map((c) => cellText(c)).find((t) => t !== null);
      if (value !== undefined && value !== null) return value;
    }
  }
  return null;
}

/** Two sheets that look equally like the log: the choice is the admin's, not the importer's. */
export const tied = (sheets: readonly DetectedSheet[]): boolean => {
  const [first, second] = sheets;
  return first !== undefined && second !== undefined && complete(first) && complete(second) && first.score === second.score;
};

/** The mapped columns point to the other log type (drawing columns in a Material upload, or the reverse): a file warning. */
function withMismatchWarning(result: LegacyImportResult, grid: Grid | undefined, mapping: LegacyMapping): LegacyImportResult {
  const sheet = grid === undefined ? null : detectSheet(grid, null);
  const other = sheet?.logType ?? null;
  if (other === null || other === mapping.logType) return result;
  const message = `The columns of this file look like a ${other === 'SD' ? 'Shop Drawing' : 'Material'} log, not a ${mapping.logType === 'SD' ? 'Shop Drawing' : 'Material'} log`;
  return { ...result, fileWarnings: [...result.fileWarnings, { code: 'LOG_TYPE_MISMATCH', message }] };
}

/** Detects the layout of every sheet; the best complete sheet wins, else the best partial one is proposed. */
export function detectLegacy(workbook: ReadWorkbook, logType: LogType): LegacyDetection {
  const sheets: DetectedSheet[] = [];
  for (const name of workbook.sheetNames) {
    const grid = workbook.grid(name);
    const found = grid === undefined ? null : detectSheet(grid, logType);
    if (found !== null) sheets.push(found);
  }
  sheets.sort((a, b) => Number(complete(b)) - Number(complete(a)) || b.score - a.score);
  const best = sheets[0];
  return { logType, sheets, proposed: best === undefined ? null : proposedMapping(best, logType), missing: best?.missing ?? [...CORE_REQUIRED, DESCRIPTOR_ANY_OF[logType][0] as LegacyField] };
}

/**
 * Imports an old-format log of ANY project (D23): with the admin's confirmed mapping, or by detecting the layout (scan
 * every sheet's first rows for the best header match, decide SD / MS, map columns by header synonyms). When every
 * required field is mapped the file is imported with the same legacy rules as the registered profiles; otherwise nothing is
 * read and the detection is returned for the admin to complete (`mapping-required`). Pure: no DB, no network.
 */
export function importLegacyAuto(input: WorkbookInput, options: LegacyAutoOptions): LegacyAutoResult {
  const workbook = openAll(input);
  if ('code' in workbook) return { kind: 'rejected', rejection: workbook };
  const named = codeInFile(workbook);
  if (named !== null && !sameProjectCode(named, options.projectCode)) {
    const message = `This file belongs to project ${named.trim()}, not ${options.projectCode}`;
    return { kind: 'rejected', rejection: { code: 'PROJECT_CODE_MISMATCH', message } };
  }
  const detection = detectLegacy(workbook, options.logType);
  const best = detection.sheets[0];
  const mapping = options.mapping ?? (best !== undefined && complete(best) && !tied(detection.sheets) ? detection.proposed : null);
  if (mapping === null) return { kind: 'mapping-required', detection };
  const built = profileFromMapping(mapping, workbook.grid(mapping.sheet), options.projectCode);
  if (built.profile === null) return { kind: 'rejected', rejection: built.rejection };
  const disciplines = options.disciplines === undefined ? {} : { disciplines: options.disciplines };
  const result = importLegacy(input, { profileId: undefined, sourceFileId: options.sourceFileId, profile: built.profile, ...disciplines });
  const warned = withMismatchWarning(result, workbook.grid(mapping.sheet), mapping);
  return { kind: 'imported', result: warned, mapping, detected: options.mapping === null };
}
