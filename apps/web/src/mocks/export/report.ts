import type { MonthChange, MonthFigure } from '@innovo/contracts';
import type { MonthFigureId } from '@innovo/domain';
import type { StoredMonthReport } from '../stored';
import type { SheetData } from './sheets';

type FrozenReport = StoredMonthReport['versions'][number];

const PARTS = [
  ['Technical issues and how they were solved', 'technicalIssues'],
  ['Actions taken', 'actionsTaken'],
  ['Impact notes', 'impactNotes'],
] as const;

const issueLine = (i: FrozenReport['issues'][number]): string =>
  `${i.title} (raised ${i.raisedOn}, ${i.closedOn === null ? 'open' : `closed ${i.closedOn}`})`;

/** The written part of a closed month in the demo PDF (the API's own export wraps long lines). */
export function reportLines({ text, issues }: FrozenReport): string[] {
  return [
    'Written report',
    ...PARTS.flatMap(([title, key]) => ['', title, ...(text[key] === '' ? '-' : text[key]).split('\n')]),
    '',
    'Issues raised or closed in the month',
    ...(issues.length === 0 ? ['-'] : issues.map(issueLine)),
  ];
}

export function reportSheet({ text, issues }: FrozenReport): SheetData {
  return {
    name: 'Written report',
    header: ['Part', 'Text'],
    rows: [...PARTS.map(([title, key]) => [title, text[key]]), ...issues.map((i) => ['Issue of the month', issueLine(i)])],
  };
}

const FIGURES: Readonly<Record<MonthFigureId, string>> = {
  TOTAL: 'Total',
  APPROVED: 'Approved',
  UNDER_REVIEW: 'Under review',
  REVISE_OR_REJECTED: 'Revise / rejected',
  OVERDUE: 'Overdue',
  LATE_VS_PLAN: 'Late vs plan',
  APPROVAL_RATE: 'Approval rate',
};

const isRate = ({ id }: MonthFigure) => id === 'APPROVAL_RATE';

function cellOf(figure: MonthFigure, value: number | null): string | number {
  if (!isRate(figure)) return value ?? '';
  return value === null ? '–' : `${(value * 100).toFixed(1)}%`;
}

/** "+12", "–3", "No change"; the approval rate in percentage points. */
function changeText(figure: MonthFigure): string {
  if (figure.change === null) return '–';
  const value = isRate(figure) ? Math.round(figure.change * 1000) / 10 : figure.change;
  if (value === 0) return 'No change';
  const size = isRate(figure) ? `${Math.abs(value).toFixed(1)} pts` : Math.abs(value).toLocaleString('en-GB');
  return `${value > 0 ? '+' : '–'}${size}`;
}

/** The month against the closed month before it, as in the API's workbook. */
export const changeSheet = (month: string, { previousMonth, figures }: MonthChange): SheetData => ({
  name: 'Change',
  header: ['Figure', previousMonth, month, 'Change'],
  rows: figures.map((f) => [FIGURES[f.id], cellOf(f, f.before), cellOf(f, f.now), changeText(f)]),
});

/** The same in the demo PDF: plain lines (the API draws the branded report, ADR-0025). */
export const changeLines = (month: string, change: MonthChange): string[] => {
  const { header, rows } = changeSheet(month, change);
  return [`Change since ${change.previousMonth}`, header.join(' | '), ...rows.map((row) => row.join(' | ')), ''];
};
