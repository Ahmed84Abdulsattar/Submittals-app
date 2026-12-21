import type { Submittal } from '@innovo/contracts';
import { LOG_TYPES, usesShopDrawingTemplate } from '@innovo/domain';
import type { CellValue, ColumnKind, SheetSpec } from '@innovo/importer';

/**
 * Sheets of the register export: one per log type that has rows, raw values and counts as in Excel (detailed shape: no
 * rates). Values are the effective ones (corrections applied); a "Corrected in app" column and a row tint mark them.
 * Each column says how the writer shows it: dates are real dates (Excel sorts and filters them), day counts whole numbers,
 * codes and statuses get the app's status colours.
 */
type MsRow = Extract<Submittal, { logType: 'MS' }>;
type DrawingRow = Exclude<Submittal, { logType: 'MS' }>;
type Column<S> = readonly [title: string, kind: ColumnKind, cell: (s: S) => CellValue];

/** A calendar day of the contract ('YYYY-MM-DD') as a Date at midnight UTC: the writer keeps it as that day. */
export function dayCell(iso: string | null): Date | null {
  return iso === null ? null : new Date(`${iso}T00:00:00.000Z`);
}

const COMMON: readonly Column<Submittal>[] = [
  ['Submittal Ref. No.', 'text', (s) => s.submittalRef],
  ['Rev.', 'text', (s) => s.rev],
  ['Latest / Superseded', 'text', (s) => s.revisionState],
  ['Discipline', 'text', (s) => s.discipline],
];

const TAIL: readonly Column<Submittal>[] = [
  ['Subcontractor', 'text', (s) => s.subcontractor],
  ['Subcon Transmittal No.', 'text', (s) => s.subconTransmittalNo],
  ['Workflow Ref.', 'text', (s) => s.workflowRef],
  ['Planned Submission Date', 'date', (s) => dayCell(s.plannedSubmissionDate)],
  ['Date Submitted', 'date', (s) => dayCell(s.dateSubmitted)],
  ['Submission Delay (days)', 'int', (s) => s.submissionDelayDays],
  ['Due Date', 'date', (s) => dayCell(s.dueDate)],
  ['Date Returned', 'date', (s) => dayCell(s.dateReturned)],
  ['Consultant Code', 'code', (s) => s.consultantCode],
  ['Status', 'status', (s) => s.status],
  ['Days Under Review', 'int', (s) => s.daysUnderReview],
  ['Overdue Days', 'int', (s) => s.overdueDays],
  ['Overdue Days source', 'text', (s) => s.overdueSource],
  ['Remarks', 'longText', (s) => s.remarks],
  ['Corrected in app', 'flag', (s) => (s.correctedInApp ? 'Yes' : '')],
  ['Source', 'text', (s) => s.source],
];

/** Shop Drawing template columns (SD and As Built share them, D41). */
const DRAWING: readonly Column<DrawingRow>[] = [
  ...COMMON,
  ['Category', 'text', (s) => s.category],
  ['Location 1', 'text', (s) => s.location1],
  ['Location 2', 'text', (s) => s.location2],
  ['Location 3', 'text', (s) => s.location3],
  ['Submittal Title / Description', 'longText', (s) => s.title],
  ['Drawing No.', 'text', (s) => s.drawingNo],
  ['Drawing Title', 'longText', (s) => s.drawingTitle],
  ['No. of Sheets', 'int', (s) => s.sheetCount],
  ...TAIL,
  ['Clear Copy', 'text', (s) => s.clearCopy],
  ['BBS', 'text', (s) => s.bbs],
];

const MATERIAL: readonly Column<MsRow>[] = [
  ...COMMON,
  ['Category', 'text', (s) => s.category],
  ['Group', 'text', (s) => s.group],
  ['Material Item', 'text', (s) => s.materialItem],
  ['Material Description', 'longText', (s) => s.materialDescription],
  ['Manufacturer', 'text', (s) => s.manufacturer],
  ['Date Received from Subcon', 'date', (s) => dayCell(s.dateReceivedFromSubcon)],
  ...TAIL,
  ['Consultant Response Ref.', 'text', (s) => s.consultantResponseRef],
  ['Next Action', 'longText', (s) => s.nextAction],
  ['Sample Required', 'text', (s) => s.sampleRequired],
  ['Sample Ref. / Location', 'text', (s) => s.sampleRef],
  ['Sustainability Review', 'text', (s) => s.sustainabilityReview],
  ['Transmittal to Subcon', 'text', (s) => s.transmittalToSubcon],
  ['Date Sent to Subcon', 'date', (s) => dayCell(s.dateSentToSubcon)],
];

/** Ref. and Rev. stay in view while scrolling right. */
const FROZEN_COLUMNS = 2;

function sheetOf<S extends Submittal>(name: string, columns: readonly Column<S>[], rows: readonly S[]): SheetSpec {
  return {
    name,
    header: columns.map(([title]) => title),
    columns: columns.map(([, kind]) => ({ kind })),
    frozenColumns: FROZEN_COLUMNS,
    rows: rows.map((s) => columns.map(([, , cell]) => cell(s))),
    correctedRows: rows.map((s) => s.correctedInApp),
  };
}

const isMaterial = (s: Submittal): s is MsRow => s.logType === 'MS';
const isDrawing = (s: Submittal): s is DrawingRow => s.logType !== 'MS';

/** One sheet per log type with rows, in the display order SD, MS, AB (the register asks for one log type, D40). */
export function registerSheets(rows: readonly Submittal[]): SheetSpec[] {
  const sheets = LOG_TYPES.flatMap((logType): SheetSpec[] => {
    const own = rows.filter((r) => r.logType === logType);
    if (own.length === 0) return [];
    const name = `${logType} Log`;
    return [usesShopDrawingTemplate(logType) ? sheetOf(name, DRAWING, own.filter(isDrawing)) : sheetOf(name, MATERIAL, own.filter(isMaterial))];
  });
  return sheets.length > 0 ? sheets : [sheetOf('Register', DRAWING, [])];
}
