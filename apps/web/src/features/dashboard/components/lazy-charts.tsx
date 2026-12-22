'use client';

import dynamic from 'next/dynamic';
import { ChartSkeleton } from '@innovo/ui';
import { dashboardMessages } from '../messages';

/** The chart card's place while the chart code arrives: the same card and plot height, so nothing jumps. */
function ChartLoading() {
  return (
    <div
      role="status"
      aria-label={dashboardMessages.charts.loading}
      className="glass-card h-full min-w-0 rounded-card p-4 sm:p-6"
    >
      <ChartSkeleton />
    </div>
  );
}

/**
 * The dashboard's charts, loaded after the page: the chart library is the largest part of the page's code, and the
 * figures above the charts (KPI ledger, projects) need none of it. Next.js needs the options written out in each call.
 */
export const StatusSplitChart = dynamic(
  () => import('./chart-cells').then((mod) => mod.StatusSplitChart),
  {
    ssr: false,
    loading: ChartLoading,
  },
);
export const RejectionChart = dynamic(
  () => import('./chart-cells').then((mod) => mod.RejectionChart),
  {
    ssr: false,
    loading: ChartLoading,
  },
);
export const GroupChart = dynamic(() => import('./chart-cells').then((mod) => mod.GroupChart), {
  ssr: false,
  loading: ChartLoading,
});
export const CategoryChart = dynamic(
  () => import('./chart-cells').then((mod) => mod.CategoryChart),
  {
    ssr: false,
    loading: ChartLoading,
  },
);
export const DisciplineChart = dynamic(
  () => import('./chart-cells').then((mod) => mod.DisciplineChart),
  {
    ssr: false,
    loading: ChartLoading,
  },
);
export const LocationChart = dynamic(
  () => import('./chart-cells').then((mod) => mod.LocationChart),
  {
    ssr: false,
    loading: ChartLoading,
  },
);
export const MonthlyProgressChart = dynamic(
  () => import('@/shared/kpi/monthly-progress-chart').then((mod) => mod.MonthlyProgressChart),
  { ssr: false, loading: ChartLoading },
);
