import type { MonthChange, MonthFigure, MonthReportText } from '@innovo/contracts';
import type { MonthFigureId } from '@innovo/domain';
import type { StoredReportVersion } from '../month-report.ports';
import { changeText, percentText } from './format';
import type { SheetData } from './register-sheets';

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

const cellOf = (figure: MonthFigure, side: 'before' | 'now'): string | number =>
  figure.id === 'APPROVAL_RATE' ? percentText(figure[side]) : (figure[side] ?? '');

/** The month against the closed month before it (docs/05 section 17): counts stay numbers in Excel. */
export const changeSheet = (month: string, { previousMonth, figures }: MonthChange): SheetData => ({
  name: 'Change',
  header: ['Figure', previousMonth, month, 'Change'],
  rows: figures.map((f) => [MONTH_FIGURE_LABELS[f.id], cellOf(f, 'before'), cellOf(f, 'now'), changeText(f)]),
});

export function reportSheets(report: StoredReportVersion): SheetData[] {
  const { text, issues } = report;
  return [
    {
      name: 'Written report',
      header: ['Part', 'Text'],
      rows: REPORT_PARTS.map(([title, key]) => [title, text[key]]),
    },
    {
      name: 'Issues of the month',
      header: ['Issue', 'Type', 'Category', 'Raised', 'Closed', 'How it was solved', 'Actions taken'],
      rows: issues.map((i) => [
        i.title,
        i.type === 'IMPACT' ? 'Impact' : 'Concern',
        i.category ?? '',
        i.raisedOn,
        i.closedOn ?? '',
        i.resolution ?? '',
        i.actionsTaken ?? '',
      ]),
    },
  ];
}
