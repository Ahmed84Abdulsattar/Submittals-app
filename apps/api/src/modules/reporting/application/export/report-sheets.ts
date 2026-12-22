import type { MonthChange, MonthFigure, MonthReportText } from '@innovo/contracts';
import type { MonthFigureId } from '@innovo/domain';
import type { CellValue, ColumnSpec, SheetSpec } from '@innovo/importer';
import { dayCell } from '../../../submittals';
import type { StoredReportVersion } from '../month-report.ports';
import { changeText, monthText } from './format';

export const MONTH_FIGURE_LABELS: Readonly<Record<MonthFigureId, string>> = {
  TOTAL: 'Total',
  APPROVED: 'Approved',
  UNDER_REVIEW: 'Under review',
  REVISE_OR_REJECTED: 'Revise / rejected',
  OVERDUE: 'Overdue',
  LATE_VS_PLAN: 'Late vs plan',
  APPROVAL_RATE: 'Approval rate',
};

export const REPORT_PARTS: readonly (readonly [string, keyof MonthReportText])[] = [
  ['Technical issues and how they were solved', 'technicalIssues'],
  ['Actions taken', 'actionsTaken'],
  ['Impact notes', 'impactNotes'],
];

/** Counts as numbers; the approval rate as the frozen fraction in a percent cell, or the app's dash when there is none. */
function cellOf(figure: MonthFigure, side: 'before' | 'now'): CellValue {
  const value = figure[side];
  if (value === null) return '–';
  return figure.id === 'APPROVAL_RATE' ? { value, kind: 'percent' } : value;
}

const text: ColumnSpec = { kind: 'text' };
const long: ColumnSpec = { kind: 'longText' };
const day: ColumnSpec = { kind: 'date' };

/** The month against the closed month before it (docs/05 section 17): counts stay numbers in Excel. */
export const changeSheet = (month: string, { previousMonth, figures }: MonthChange): SheetSpec => ({
  name: 'Change',
  layout: 'summary',
  header: ['Figure', monthText(previousMonth), monthText(month), 'Change'],
  columns: [text, { kind: 'int' }, { kind: 'int' }, text],
  rows: figures.map((f) => [MONTH_FIGURE_LABELS[f.id], cellOf(f, 'before'), cellOf(f, 'now'), changeText(f)]),
});

/** The written report and the issues of the month, each on its own sheet. */
export function reportSheets(report: StoredReportVersion): SheetSpec[] {
  const { text: written, issues } = report;
  return [
    {
      name: 'Written report',
      layout: 'summary',
      header: ['Part', 'Text'],
      columns: [text, { kind: 'longText', width: 80 }],
      rows: REPORT_PARTS.map(([title, key]) => [title, written[key]]),
    },
    {
      name: 'Issues of the month',
      // Issue titles and texts are typed by any engineer: formula-looking text gets the apostrophe (owner, 21 Dec 2026).
      quoteFormulaText: true,
      header: ['Issue', 'Type', 'Category', 'Raised', 'Closed', 'How it was solved', 'Actions taken'],
      columns: [long, text, text, day, day, long, long],
      rows: issues.map((i) => [
        i.title,
        i.type === 'IMPACT' ? 'Impact' : 'Concern',
        i.category,
        dayCell(i.raisedOn),
        dayCell(i.closedOn),
        i.resolution,
        i.actionsTaken,
      ]),
    },
  ];
}
