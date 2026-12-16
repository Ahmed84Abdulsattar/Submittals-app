import type { KpiSummary, Rate, Status, StatusByCategoryRow, StatusByGroupRow, StatusShare } from '@innovo/contracts';
import type { ChartTable } from '@innovo/ui';
import { displayLabel } from '@/shared/kpi';
import { formatCount, formatPercent } from '@/shared/project';
import { dashboardMessages } from './messages';

const text = dashboardMessages.charts.table;

const STATUS_ORDER: readonly Status[] = ['A', 'B', 'C', 'D', 'E', 'TR', 'UR', 'NS'];

interface Line {
  readonly label: string;
  readonly statuses: readonly StatusShare[];
  readonly total: number;
  readonly overdue: number | null;
  readonly approvalRate: Rate;
}

const cellsOf = (line: Line): string[] => [
  line.label,
  ...STATUS_ORDER.map((code) => formatCount(line.statuses.find((s) => s.status === code)?.count ?? 0)),
  formatCount(line.total),
  line.overdue === null ? '' : formatCount(line.overdue),
  // Blank for a line without submittals, as in the Excel.
  line.approvalRate === null ? '' : formatPercent(line.approvalRate),
];

/** The tables of the Excel's Dashboard: counts per status, Total, Overdue and % Approved, with the TOTAL line last. */
function statusTable(heading: string, lines: readonly Line[], kpis: KpiSummary): ChartTable {
  const total: Line = {
    label: text.total,
    statuses: kpis.statusDistribution,
    total: kpis.tiles.total,
    overdue: kpis.tiles.overdue.count,
    approvalRate: kpis.approvalRate,
  };
  return {
    columns: [heading, ...STATUS_ORDER, text.totalColumn, text.overdue, text.approved],
    rows: [...lines, total].map(cellsOf),
  };
}

export const groupTable = (kpis: KpiSummary): ChartTable =>
  statusTable(
    dashboardMessages.charts.groupCategory,
    kpis.statusByGroup.map((row: StatusByGroupRow) => ({ ...row, label: displayLabel(row.group) })),
    kpis,
  );

/** Undefined in months closed before the table existed: the chart then keeps its own table of shares. */
export const categoryTable = (kpis: KpiSummary): ChartTable | undefined =>
  kpis.statusByCategory.length === 0
    ? undefined
    : statusTable(
        dashboardMessages.charts.categoryCategory,
        kpis.statusByCategory.map((row: StatusByCategoryRow) => ({ ...row, label: displayLabel(row.category) })),
        kpis,
      );
