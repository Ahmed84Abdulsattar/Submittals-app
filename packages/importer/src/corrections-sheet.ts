import type { LogType } from '@innovo/domain';
import { UNIFIED_PROFILES } from './unified/profiles';
import type { ColumnSpec, SheetSpec } from './write-sheets';

/** One correction as the export writes it (the `Correction` of the API, by shape). */
export interface CorrectionLine {
  readonly projectId: string;
  readonly rowIdentity: { readonly logType: LogType; readonly submittalRef: string; readonly rev: number };
  readonly sheet: string | null;
  readonly rowNumber: number | null;
  readonly field: string;
  readonly excelValue: string | number | null;
  readonly correctedValue: string | number | null;
  readonly conflictExcelValue: string | number | null;
  readonly reason: string;
  readonly status: 'ACTIVE' | 'CONFLICT' | 'RESOLVED' | 'WITHDRAWN';
  readonly createdBy: { readonly name: string };
  readonly createdAt: string;
  readonly resolvedBy: { readonly name: string } | null;
  readonly resolvedAt: string | null;
  readonly resolutionReason: string | null;
}

const HEADER = [
  'Project', 'Log', 'Submittal Ref. No.', 'Rev.', 'Field', 'Excel value', 'Corrected value', 'Excel value now (conflict)', 'Reason', 'State',
  'Corrected by', 'Corrected at', 'Excel sheet', 'Excel row', 'Closed by', 'Closed at', 'Closing note',
];

const text: ColumnSpec = { kind: 'text' };
const at: ColumnSpec = { kind: 'dateTime' };
const note: ColumnSpec = { kind: 'longText', width: 40 };

/** Kinds of the HEADER columns, in the same order (the times are instants, shown in the workbook's business time zone). */
const COLUMNS: readonly ColumnSpec[] = [
  text, text, text, { kind: 'int' }, text, text, text, text, note, text,
  text, at, text, { kind: 'int' }, text, at, note,
];

/** The words the app shows for the state of a correction (also used in the export's filter line). */
export const CORRECTION_STATE_NAMES: Readonly<Record<CorrectionLine['status'], string>> = {
  ACTIVE: 'In force',
  CONFLICT: 'Conflict',
  RESOLVED: 'Closed',
  WITHDRAWN: 'Withdrawn',
};

/** The column title of a field in the Excel template, so a line can be found in the log without a dictionary. */
export function columnTitleOf(logType: LogType, field: string): string {
  const profile = UNIFIED_PROFILES.find((p) => p.logType === logType);
  return profile?.fields.find((f) => f.field === field)?.header ?? field;
}


/** The Corrections page as one sheet: one line per correction, in the order given. */
export function correctionsSheet(lines: readonly CorrectionLine[], projectCode: (projectId: string) => string): SheetSpec {
  const rows = lines.map((c) => [
    projectCode(c.projectId), c.rowIdentity.logType, c.rowIdentity.submittalRef, c.rowIdentity.rev,
    columnTitleOf(c.rowIdentity.logType, c.field), c.excelValue, c.correctedValue, c.conflictExcelValue, c.reason, CORRECTION_STATE_NAMES[c.status],
    c.createdBy.name, c.createdAt, c.sheet, c.rowNumber, c.resolvedBy?.name ?? null, c.resolvedAt, c.resolutionReason,
  ]);
  return { name: 'Corrections', header: HEADER, columns: COLUMNS, frozenColumns: 4, rows };
}
