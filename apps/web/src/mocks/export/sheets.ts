import type { KpiSummary, MonthEndSnapshot, Submittal } from '@innovo/contracts';

/** Sheet data for the xlsx exports. Detail sheets show raw values as in Excel; the summary sheet follows the percentage rule. */
export interface SheetData {
  readonly name: string;
  readonly header: readonly string[];
  readonly rows: readonly (readonly (string | number | null)[])[];
}

type Cell = string | number | null;

const COMMON_HEAD = ['Submittal Ref. No.', 'Rev.', 'Latest / Superseded', 'Discipline'] as const;
const TAIL_HEAD = [
  'Subcontractor',
  'Subcon Transmittal No.',
  'Workflow Ref.',
  'Planned Submission Date',
  'Date Submitted',
  'Submission Delay (days)',
  'Due Date',
  'Date Returned',
  'Consultant Code',
  'Status',
  'Days Under Review',
  'Overdue Days',
  'Overdue Days source',
  'Remarks',
  'Corrected in app',
  'Source',
] as const;

const common = (s: Submittal): Cell[] => [s.submittalRef, s.rev, s.revisionState, s.discipline];
const tail = (s: Submittal): Cell[] => [
  s.subcontractor,
  s.subconTransmittalNo,
  s.workflowRef,
  s.plannedSubmissionDate,
  s.dateSubmitted,
  s.submissionDelayDays,
  s.dueDate,
  s.dateReturned,
  s.consultantCode,
  s.status,
  s.daysUnderReview,
  s.overdueDays,
  s.overdueSource,
  s.remarks,
  s.correctedInApp ? 'Yes' : '',
  s.source,
];

/** Shop Drawing template columns: SD and As Built rows. */
function sdRow(s: Submittal): Cell[] {
  if (s.logType === 'MS') return [];
  return [
    ...common(s),
    s.category,
    s.location1,
    s.location2,
    s.location3,
    s.title,
    s.drawingNo,
    s.drawingTitle,
    s.sheetCount,
    ...tail(s),
    s.clearCopy,
    s.bbs,
  ];
}

function msRow(s: Submittal): Cell[] {
  if (s.logType !== 'MS') return [];
  return [
    ...common(s),
    s.category,
    s.group,
    s.materialItem,
    s.materialDescription,
    s.manufacturer,
    s.dateReceivedFromSubcon,
    ...tail(s),
    s.consultantResponseRef,
    s.nextAction,
    s.sampleRequired,
    s.sampleRef,
    s.sustainabilityReview,
    s.transmittalToSubcon,
    s.dateSentToSubcon,
  ];
}

const SD_HEAD = [
  ...COMMON_HEAD,
  'Category',
  'Location 1',
  'Location 2',
  'Location 3',
  'Submittal Title / Description',
  'Drawing No.',
  'Drawing Title',
  'No. of Sheets',
  ...TAIL_HEAD,
  'Clear Copy',
  'BBS',
];
const MS_HEAD = [
  ...COMMON_HEAD,
  'Category',
  'Group',
  'Material Item',
  'Material Description',
  'Manufacturer',
  'Date Received from Subcon',
  ...TAIL_HEAD,
  'Consultant Response Ref.',
  'Next Action',
  'Sample Required',
  'Sample Ref. / Location',
  'Sustainability Review',
  'Transmittal to Subcon',
  'Date Sent to Subcon',
];

/** One sheet per log type that has rows. */
export function registerSheets(rows: readonly Submittal[]): SheetData[] {
  const sd = rows.filter((r) => r.logType === 'SD');
  const ms = rows.filter((r) => r.logType === 'MS');
  const ab = rows.filter((r) => r.logType === 'AB');
  const sheets: SheetData[] = [];
  if (sd.length > 0) sheets.push({ name: 'SD Log', header: SD_HEAD, rows: sd.map(sdRow) });
  if (ms.length > 0) sheets.push({ name: 'MS Log', header: MS_HEAD, rows: ms.map(msRow) });
  // As Built has the Shop Drawing columns (D41).
  if (ab.length > 0) sheets.push({ name: 'AB Log', header: SD_HEAD, rows: ab.map(sdRow) });
  return sheets.length > 0 ? sheets : [{ name: 'Register', header: SD_HEAD, rows: [] }];
}

/**
 * The portfolio register export (GET /portfolio/exports/submittals): the register sheets with a leading "Project" column
 * (the project code), as the API writes them. Rows keep their order within a log type, so row i of a sheet is the i-th
 * row of that log type.
 */
export function portfolioRegisterSheets(
  rows: readonly Submittal[],
  projectCode: (projectId: string) => string,
): SheetData[] {
  return registerSheets(rows).map((sheet) => {
    const own = rows.filter((r) => `${r.logType} Log` === sheet.name);
    return {
      ...sheet,
      header: ['Project', ...sheet.header],
      rows: sheet.rows.map((cells, i) => {
        const row = own[i];
        return [row === undefined ? null : projectCode(row.projectId), ...cells];
      }),
    };
  });
}

const percent = (rate: number | null): string =>
  rate === null ? '-' : `${(rate * 100).toFixed(1)} %`;

/** The summary page of a closed month: percent first, count second (docs/05 section 10.9). */
export function summaryLines(snapshot: MonthEndSnapshot): string[] {
  const { tiles, rejection } = snapshot.kpis;
  const tile = (label: string, t: { count: number; rate: number | null }, of: number) =>
    `${label}: ${percent(t.rate)}  (${t.count} of ${of})`;
  return [
    `Month-end report ${snapshot.month} (${snapshot.logType}), version ${snapshot.version}`,
    `Report date ${snapshot.reportDate}. Closed ${snapshot.closedAt.slice(0, 10)} ${snapshot.closedBy === null ? 'automatically' : `by ${snapshot.closedBy.name}`}.`,
    ...(snapshot.trigger === 'BASELINE' ? [`Reconstructed at go-live from the log as it was on ${snapshot.closedAt.slice(0, 10)}.`] : []),
    snapshot.reason === null ? '' : `Reason: ${snapshot.reason}`,
    '',
    `Total submittals: ${tiles.total}`,
    tile('Approved (A+B)', tiles.approved, tiles.total),
    tile('Under review (UR)', tiles.underReview, tiles.total),
    tile('Revise / Rejected (C+D)', tiles.reviseOrRejected, tiles.total),
    tile('Overdue w/ consultant', tiles.overdue, snapshot.kpis.bases.withConsultant),
    tile('Late vs plan', tiles.lateVsPlan, snapshot.kpis.bases.notSubmitted),
    `Rejection target ${percent(rejection.target)}: ${rejection.met === null ? '-' : rejection.met ? 'met' : 'not met'}`,
  ];
}

const progressSheet = (snapshot: MonthEndSnapshot): SheetData => ({
  name: 'Progress',
  header: ['Month', 'Submitted', 'Approved', 'Cumulative approval %'],
  rows: snapshot.monthlyProgress.months.map((m) => [
    m.month,
    m.submitted,
    m.approved,
    percent(m.cumulativeApprovalRate),
  ]),
});

const subcontractorsSheet = (snapshot: MonthEndSnapshot): SheetData => ({
  name: 'Subcontractors',
  header: [
    'Subcontractor',
    'Total',
    'Approved',
    'Under review',
    'Revise / Rejected',
    'Overdue',
    'Approval rate',
  ],
  rows: snapshot.subcontractors.map((s) => [
    s.name,
    s.total,
    s.approved,
    s.underReview,
    s.reviseOrRejected,
    s.overdue,
    percent(s.approvalRate),
  ]),
});

const summarySheet = (snapshot: MonthEndSnapshot, kpis: KpiSummary): SheetData => ({
  name: 'Summary',
  header: ['Figure'],
  rows: [
    ...summaryLines(snapshot).map((l) => [l]),
    ...kpis.byDiscipline.map((b) => [
      `${b.label}: ${b.total} (approved ${percent(b.approved.rate)})`,
    ]),
  ],
});

/** The sheets of a closed month's workbook: summary, subcontractors, progress, then the frozen rows. */
export function snapshotSheets(
  snapshot: MonthEndSnapshot,
  rows: readonly Submittal[],
  kpis: KpiSummary,
): SheetData[] {
  return [
    summarySheet(snapshot, kpis),
    subcontractorsSheet(snapshot),
    progressSheet(snapshot),
    ...registerSheets(rows),
  ];
}
