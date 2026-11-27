import type { Submittal } from '@innovo/contracts';
import { LOG_TYPES, usesShopDrawingTemplate } from '@innovo/domain';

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

/** One sheet per log type that has rows (SD, MS, AB); As Built has the Shop Drawing columns (D41). */
export function registerSheets(rows: readonly Submittal[]): SheetData[] {
  const sheets = LOG_TYPES.flatMap((logType): SheetData[] => {
    const own = rows.filter((r) => r.logType === logType);
    if (own.length === 0) return [];
    const drawing = usesShopDrawingTemplate(logType);
    return [{ name: `${logType} Log`, header: drawing ? SD_HEAD : MS_HEAD, rows: own.map(drawing ? sdRow : msRow) }];
  });
  return sheets.length > 0 ? sheets : [{ name: 'Register', header: SD_HEAD, rows: [] }];
}

