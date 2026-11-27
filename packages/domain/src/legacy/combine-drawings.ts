import type { Status } from '../codes';
import type { IsoDate } from '../dates';
import { refKeyOf, statusOf } from '../rules/revision';
import type { LegacyDrawing, SubmittalRowData } from '../submittal';
import type { RowWarning } from '../warnings';

/** Precedence of drawing statuses: worst wins (ADR-0011 A2). E and TR are outside it. */
const SEVERITY: Partial<Record<Status, number>> = { D: 5, C: 4, UR: 3, B: 2, A: 1 };

/** Fields whose differing non-blank values across drawings raise MIXED_DRAWING_VALUES. */
const TRACKED = [
  'category',
  'location1',
  'location2',
  'location3',
  'subcontractor',
  'title',
] as const;
type Tracked = (typeof TRACKED)[number];

export interface CombinedDrawings {
  /** One record per Ref. + Rev., in order of first appearance. */
  readonly rows: readonly SubmittalRowData[];
  readonly warnings: readonly RowWarning[];
}

/** A drawing's own status; a drawing without code or dates counts as UR. */
function drawingStatus(row: SubmittalRowData): Status {
  return statusOf(row) ?? 'UR';
}

/** Worst status: D > C > UR > B > A; E only if every drawing is E, TR only if every drawing is TR; E+TR only -> E. */
export function worstDrawingStatus(statuses: readonly Status[]): Status {
  const ranked = statuses.filter((s) => SEVERITY[s] !== undefined);
  if (ranked.length > 0)
    return ranked.reduce((a, b) => ((SEVERITY[b] ?? 0) > (SEVERITY[a] ?? 0) ? b : a));
  return statuses.every((s) => s === 'TR') ? 'TR' : 'E';
}

function blank(value: string | null): boolean {
  return value === null || value.trim() === '';
}

function firstNonBlank(
  rows: readonly SubmittalRowData[],
  field:
    | Tracked
    | 'folderLink'
    | 'subconTransmittalNo'
    | 'workflowRef'
    | 'remarks'
    | 'clearCopy'
    | 'bbs'
    | 'drawingNo'
    | 'drawingTitle',
): string | null {
  return rows.map((r) => r[field]).find((v) => !blank(v)) ?? null;
}

/** Non-blank values differ, trimmed and case-sensitive (as profiled for legacy-expected.json). */
function differs(rows: readonly SubmittalRowData[], field: Tracked): boolean {
  const values = rows.map((r) => r[field]).filter((v): v is string => !blank(v));
  return new Set(values.map((v) => v.trim())).size > 1;
}

function earliest(dates: readonly (IsoDate | null)[]): IsoDate | null {
  const present = dates.filter((d): d is IsoDate => d !== null).sort();
  return present[0] ?? null;
}

function latestIfAll(dates: readonly (IsoDate | null)[]): IsoDate | null {
  if (dates.some((d) => d === null)) return null;
  return [...(dates as IsoDate[])].sort().at(-1) ?? null;
}

function combineGroup(rows: readonly SubmittalRowData[]): SubmittalRowData {
  const first = rows[0] as SubmittalRowData;
  const drawings: LegacyDrawing[] = rows.map((r) => ({
    drawingNo: r.drawingNo,
    title: r.drawingTitle,
    status: drawingStatus(r),
  }));
  const status = worstDrawingStatus(drawings.map((d) => d.status));
  const categoryRow = rows.find((r) => !blank(r.category));
  return {
    ...first,
    consultantCode: status === 'UR' || status === 'NS' ? null : status,
    dateSubmitted: earliest(rows.map((r) => r.dateSubmitted)),
    dateReturned: latestIfAll(rows.map((r) => r.dateReturned)),
    plannedSubmissionDate: earliest(rows.map((r) => r.plannedSubmissionDate)),
    category: categoryRow?.category ?? null,
    sourceDiscipline:
      categoryRow?.sourceDiscipline ??
      rows.find((r) => !blank(r.sourceDiscipline))?.sourceDiscipline ??
      null,
    location1: firstNonBlank(rows, 'location1'),
    location2: firstNonBlank(rows, 'location2'),
    location3: firstNonBlank(rows, 'location3'),
    subcontractor: firstNonBlank(rows, 'subcontractor'),
    title: firstNonBlank(rows, 'title'),
    folderLink: firstNonBlank(rows, 'folderLink'),
    subconTransmittalNo: firstNonBlank(rows, 'subconTransmittalNo'),
    workflowRef: firstNonBlank(rows, 'workflowRef'),
    remarks: firstNonBlank(rows, 'remarks'),
    clearCopy: firstNonBlank(rows, 'clearCopy'),
    bbs: firstNonBlank(rows, 'bbs'),
    drawingNo: first.drawingNo,
    drawingTitle: first.drawingTitle,
    sheetCount: rows.length,
    drawings,
  };
}

function warningsOf(rows: readonly SubmittalRowData[], combined: SubmittalRowData): RowWarning[] {
  const warnings: RowWarning[] = [];
  const statuses = new Set(combined.drawings.map((d) => d.status));
  if (statuses.size > 1) {
    const message = `Drawings have different statuses (${[...statuses].join(', ')}); the worst is used`;
    warnings.push({
      code: 'MIXED_DRAWING_STATUS',
      row: combined.sourceRow,
      field: 'consultantCode',
      message,
    });
  }
  const mixed = TRACKED.filter((field) => differs(rows, field));
  if (mixed.length > 0) {
    const message = `Drawings differ in ${mixed.join(', ')}; the first non-blank value is used`;
    warnings.push({
      code: 'MIXED_DRAWING_VALUES',
      row: combined.sourceRow,
      field: mixed[0] ?? null,
      message,
    });
  }
  return warnings;
}

/**
 * Legacy Shop Drawing logs have one row per drawing (Q11: count per submittal). Combines the drawing rows of ONE source
 * file into one submittal record per Ref. No. + Rev. (ADR-0011 A2), before L/S/X: worst status, earliest submitted /
 * planned, latest returned only when every drawing is returned, No. of Sheets = drawings, `drawings[]` kept, other fields
 * the first non-blank value. MS rows and unified rows are never combined.
 */
export function combineDrawingRows(rows: readonly SubmittalRowData[]): CombinedDrawings {
  const groups = new Map<string, SubmittalRowData[]>();
  for (const row of rows) {
    const key = `${refKeyOf(row.submittalRef)}|${row.rev}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const combined: SubmittalRowData[] = [];
  const warnings: RowWarning[] = [];
  for (const group of groups.values()) {
    const record = combineGroup(group);
    combined.push(record);
    warnings.push(...warningsOf(group, record));
  }
  return { rows: combined, warnings };
}
