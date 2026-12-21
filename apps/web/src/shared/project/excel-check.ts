import { formatCount, formatPercentTrim } from '@innovo/ui';
import type { DashboardCheck, DashboardComparison, DashboardFigure } from '@innovo/contracts';

/** Words for the check against the Excel's own Dashboard sheet (ADR-0027); the comparison itself comes from the API. */
export const excelCheckText: {
  readonly results: Readonly<Record<DashboardCheck['result'], string>>;
  readonly figures: Readonly<Record<DashboardFigure, string>>;
} = {
  results: {
    AGREES: 'Agrees with the Excel Dashboard',
    DIFFERS: 'Differs from the Excel Dashboard',
    NOT_SAVED: 'Dashboard figures not saved by Excel',
  },
  figures: {
    total: 'Total',
    approved: 'Approved',
    underReview: 'Under review',
    reviseOrRejected: 'Revise / rejected',
    overdue: 'Overdue',
    approvalRate: 'Approval rate',
  },
};

/** "34", "38.2%", or "–" for a value that is not there. */
export function formatExcelFigure(figure: DashboardFigure, value: number | null): string {
  if (value === null) return '–';
  return figure === 'approvalRate' ? formatPercentTrim(value) : formatCount(value);
}

/** "Total: Excel 34, app 31". */
export const differenceText = ({ figure, excel, app }: DashboardComparison): string =>
  `${excelCheckText.figures[figure]}: Excel ${formatExcelFigure(figure, excel)}, app ${formatExcelFigure(figure, app)}`;

export const differencesOf = (check: DashboardCheck): DashboardComparison[] => check.figures.filter((f) => f.agrees === false);
