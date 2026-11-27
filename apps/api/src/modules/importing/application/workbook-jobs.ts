import {
  detectFile,
  importLegacy,
  importLegacyAuto,
  workbookSheets,
  type FileDetection,
  type FileRejection,
  type LegacyAutoResult,
  type LegacyLogType,
  type LegacyMapping,
  type WorkbookSheetInfo,
} from '@innovo/importer';
import { parseLegacy, parseLegacyMapping, parseUnified, type ParsedFile, type UnifiedParseOptions } from './parse-file';

/** What step 1 of the one-step import (D30) reads of a workbook: its detection, the parse it allows, the sheet list. */
export type AnalysedWorkbook =
  | { readonly kind: 'REFUSED'; readonly rejection: FileRejection }
  | { readonly kind: 'UNIFIED'; readonly parsed: ParsedFile; readonly sheets: readonly WorkbookSheetInfo[] }
  | {
      readonly kind: 'LEGACY';
      readonly detected: Extract<FileDetection, { kind: 'LEGACY' }>;
      /** Null when the layout needs the admin's mapping first. */
      readonly parsed: ParsedFile | null;
      readonly sheets: readonly WorkbookSheetInfo[];
    };

const NO_MAPPING: LegacyMapping = { sheet: '', headerRow: 1, logType: 'SD', columns: {} };

/**
 * Every read of an uploaded workbook, by name: input and output are plain data, so a job runs the same in this thread
 * or in a worker thread (security review L7: parsing must not block the API's event loop). Pure: packages/importer only.
 */
export interface WorkbookJobs {
  analyse: { input: { bytes: Uint8Array; fileName: string; reportDate: string }; output: AnalysedWorkbook };
  unified: { input: { bytes: Uint8Array; options: UnifiedParseOptions }; output: ParsedFile };
  legacy: { input: { bytes: Uint8Array; profileId: string; sourceFileId: string }; output: ParsedFile };
  legacyMapping: {
    input: { bytes: Uint8Array; mapping: LegacyMapping; projectCode: string; sourceFileId: string };
    output: ParsedFile;
  };
  legacyAuto: {
    input: { bytes: Uint8Array; projectCode: string; logType: LegacyLogType; mapping: LegacyMapping | null };
    output: LegacyAutoResult;
  };
  /** The first registered profile (of the ids given, in order) that reads the file; null when none does. */
  legacyProfileProbe: { input: { bytes: Uint8Array; profileIds: readonly string[] }; output: string | null };
}

export type WorkbookJobKind = keyof WorkbookJobs;
export type WorkbookJobInput<K extends WorkbookJobKind> = WorkbookJobs[K]['input'];
export type WorkbookJobOutput<K extends WorkbookJobKind> = WorkbookJobs[K]['output'];

/** The sheets of a readable parse (empty for a rejected one). */
const sheetsOf = (bytes: Uint8Array, parsed: ParsedFile | null): readonly WorkbookSheetInfo[] =>
  parsed !== null && parsed.rejection === null ? workbookSheets(bytes, parsed.sheet) : [];

function analyse({ bytes, fileName, reportDate }: WorkbookJobInput<'analyse'>): AnalysedWorkbook {
  const detected = detectFile(bytes, fileName);
  if (detected.kind === 'REFUSED') return detected;
  if (detected.kind === 'UNIFIED') {
    const parsed = parseUnified(bytes, { reportDate, expectedProjectCode: null, expectedLogType: null });
    return { kind: 'UNIFIED', parsed, sheets: sheetsOf(bytes, parsed) };
  }
  let parsed: ParsedFile | null = null;
  if (detected.profileId !== null) parsed = parseLegacy(bytes, detected.profileId, 'probe');
  else if (detected.ready && detected.detection !== null)
    parsed = parseLegacyMapping(bytes, detected.detection.proposed ?? NO_MAPPING, detected.projectCode ?? '(unknown)', 'probe');
  return { kind: 'LEGACY', detected, parsed, sheets: sheetsOf(bytes, parsed) };
}

export const WORKBOOK_JOBS: { readonly [K in WorkbookJobKind]: (input: WorkbookJobInput<K>) => WorkbookJobOutput<K> } = {
  analyse,
  unified: ({ bytes, options }) => parseUnified(bytes, options),
  legacy: ({ bytes, profileId, sourceFileId }) => parseLegacy(bytes, profileId, sourceFileId),
  legacyMapping: ({ bytes, mapping, projectCode, sourceFileId }) => parseLegacyMapping(bytes, mapping, projectCode, sourceFileId),
  legacyAuto: ({ bytes, projectCode, logType, mapping }) => importLegacyAuto(bytes, { sourceFileId: 'probe', projectCode, logType, mapping }),
  legacyProfileProbe: ({ bytes, profileIds }) =>
    profileIds.find((profileId) => importLegacy(bytes, { profileId, sourceFileId: 'probe' }).rejection === null) ?? null,
};

/** Runs one workbook job: in a worker thread pool in the API (infrastructure), in this thread in unit tests. */
export interface WorkbookReader {
  read<K extends WorkbookJobKind>(kind: K, input: WorkbookJobInput<K>): Promise<WorkbookJobOutput<K>>;
}
export const WORKBOOK_READER = Symbol('WORKBOOK_READER');

/** The job in this thread: same results as the pool, used by unit tests and as the reference of its tests. */
export class InProcessWorkbookReader implements WorkbookReader {
  read<K extends WorkbookJobKind>(kind: K, input: WorkbookJobInput<K>): Promise<WorkbookJobOutput<K>> {
    try {
      const job: (input: WorkbookJobInput<K>) => WorkbookJobOutput<K> = WORKBOOK_JOBS[kind];
      return Promise.resolve(job(input));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
