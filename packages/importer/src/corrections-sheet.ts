import type { LogType } from '@innovo/domain';
import { UNIFIED_PROFILES } from './unified/profiles';
import type { SheetSpec } from './write-sheets';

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
  'Corrected by', 'Corrected at (UTC)', 'Excel sheet', 'Excel row', 'Closed by', 'Closed at (UTC)', 'Closing note',
];

const STATES: Readonly<Record<CorrectionLine['status'], string>> = {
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

/** "2026-12-17 08:30" from an ISO date-time (UTC). */
const minute = (iso: string | null): string | null => (iso === null ? null : iso.slice(0, 16).replace('T', ' '));

/** The Corrections page as one sheet (API and mock API): one line per correction, in the order given. */
export function correctionsSheet(lines: readonly CorrectionLine[], projectCode: (projectId: string) => string): SheetSpec {
  const rows = lines.map((c) => [
    projectCode(c.projectId), c.rowIdentity.logType, c.rowIdentity.submittalRef, c.rowIdentity.rev,
    columnTitleOf(c.rowIdentity.logType, c.field), c.excelValue, c.correctedValue, c.conflictExcelValue, c.reason, STATES[c.status],
    c.createdBy.name, minute(c.createdAt), c.sheet, c.rowNumber, c.resolvedBy?.name ?? null, minute(c.resolvedAt), c.resolutionReason,
  ]);
  return { name: 'Corrections', header: HEADER, rows };
}
