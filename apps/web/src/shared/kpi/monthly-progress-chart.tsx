import type { ReactNode } from 'react';
import { ProgressChart, type ChartRow } from '@innovo/ui';
import type { MonthlyProgress } from '@innovo/contracts';
import { formatMonthShort } from './format';
import { kpiMessages as text } from './messages';

/** One row per month: counts and the cumulative approval rate exactly as the API sent them. */
export function progressRows(progress: MonthlyProgress): ChartRow[] {
  return progress.months.map((m) => ({
    label: formatMonthShort(m.month),
    submitted: m.submitted,
    approved: m.approved,
    rate: m.cumulativeApprovalRate,
  }));
}

interface MonthlyProgressChartProps {
  progress: MonthlyProgress;
  title?: string;
  description?: string;
  /** Extra classes for the card (e.g. `h-full` in a grid cell). */
  className?: string;
  /** Progress page: the month selector replaces the chart's own month labels, inside the card (ProgressChart `axis`). */
  axis?: ReactNode;
}

/** Submitted and approved per month (every revision, as the template's Dashboard) with the cumulative approval line. */
export function MonthlyProgressChart({ progress, title = text.progressTitle, description, className, axis }: MonthlyProgressChartProps) {
  return (
    <ProgressChart
      className={className}
      axis={axis}
      title={title}
      description={description ?? text.progressDescription}
      data={progressRows(progress)}
      categoryLabel={text.month}
      bars={[
        { key: 'submitted', label: text.submitted, color: 'shopDrawings' },
        { key: 'approved', label: text.approved, color: 'A' },
      ]}
      line={{ key: 'rate', label: text.cumulativeApproval, color: 'shopDrawings' }}
    />
  );
}
