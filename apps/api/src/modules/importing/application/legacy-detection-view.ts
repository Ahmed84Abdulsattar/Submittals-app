import type { AnalysisMappingRequired, DetectedSheet as DetectedSheetView, LegacyFieldInfo } from '@innovo/contracts';
import { LEGACY_CORE_REQUIRED, LEGACY_FIELD_LABELS, type DetectedSheet, type LegacyDetection, type LegacyLogType } from '@innovo/importer';

/** Fields of the other log only: not offered when mapping an SD (or an MS) log. */
const SD_ONLY = new Set(['drawingNo', 'drawingTitle', 'sheetCount', 'bbs', 'clearCopy', 'title']);
const MS_ONLY = new Set(['materialDescription', 'manufacturer', 'sampleRequired', 'sampleRef', 'sustainabilityReview', 'transmittalToSubcon', 'consultantResponseRef', 'dateReceivedFromSubcon']);

/** Excel column letters of a 1-based column number (1 = A, 27 = AA). */
export function columnLetters(column: number): string {
  let n = column;
  let out = '';
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

const sheetView = (sheet: DetectedSheet): DetectedSheetView => {
  const view = {
  name: sheet.sheet,
  headerRow: sheet.headerRow,
  logType: sheet.logType,
  headers: sheet.headers.map((h) => ({ column: h.column + 1, letter: columnLetters(h.column + 1), header: h.header })),
  proposed: Object.fromEntries([...sheet.mapped].map(([field, column]) => [field, column.header])),
  missing: [...sheet.missing],
  sampleRows: sheet.sampleRows.map((r) => [...r]),
  };
  return view;
};

/** The fields an admin can assign a header to for a log type, with their labels; the core ones are required. */
export function fieldInfos(logType: LegacyLogType): LegacyFieldInfo[] {
  const other = logType === 'SD' ? MS_ONLY : SD_ONLY;
  return Object.entries(LEGACY_FIELD_LABELS)
    .filter(([field]) => !other.has(field))
    .map(([field, label]) => ({ field, label, required: LEGACY_CORE_REQUIRED.includes(field as never) }));
}

/** What the analysis of an old-format file shows when the admin must map its columns (part of AnalysisMappingRequired). */
export type MappingRequiredView = Pick<AnalysisMappingRequired, 'outcome' | 'uploadId' | 'fileName' | 'logType' | 'sheet' | 'sheets' | 'fields'>;

export function mappingRequiredView(input: {
  readonly uploadId: string;
  readonly fileName: string;
  readonly logType: LegacyLogType;
  readonly detection: LegacyDetection;
}): MappingRequiredView | null {
  const [best, ...rest] = input.detection.sheets;
  if (best === undefined) return null;
  return {
    outcome: 'MAPPING_REQUIRED',
    uploadId: input.uploadId,
    fileName: input.fileName,
    logType: input.logType,
    sheet: best.sheet,
    sheets: [sheetView(best), ...rest.map(sheetView)],
    fields: fieldInfos(input.logType),
  };
}
