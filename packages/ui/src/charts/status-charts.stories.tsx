import type { Meta, StoryObj } from '@storybook/react-vite';
import { BarChart } from './bar-chart';
import type { ChartSeries } from './chart-theme';
import { DonutChart, type DonutSlice } from './donut-chart';
import { PercentBarChart } from './percent-bar-chart';
import { ProgressChart } from './progress-chart';

const meta = {
  title: 'Charts/Status letters (one status palette)',
  parameters: { layout: 'padded' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Letters and descriptions are project data from the API; here they are the unified-template codes. */
const letters: ChartSeries[] = [
  { key: 'a', label: 'Approved', color: 'A', code: 'A', description: 'Approved' },
  { key: 'b', label: 'Approved as noted', color: 'B', code: 'B', description: 'Approved as noted' },
  {
    key: 'c',
    label: 'Revise and resubmit',
    color: 'C',
    code: 'C',
    description: 'Revise and resubmit',
  },
  { key: 'd', label: 'Rejected', color: 'D', code: 'D', description: 'Rejected' },
  {
    key: 'e',
    label: 'For information',
    color: 'E',
    code: 'E',
    description: 'For information / record',
  },
  { key: 'ur', label: 'Under review', color: 'UR', code: 'UR', description: 'Under review' },
  {
    key: 'ns',
    label: 'Not submitted',
    color: 'NS',
    code: 'NS',
    description: 'Not submitted (planned)',
  },
];

const buckets: ChartSeries[] = [
  { key: 'ab', label: 'Approved', color: 'A', code: 'A·B', description: 'A + B: approved' },
  {
    key: 'cd',
    label: 'Revise / rejected',
    color: 'C',
    code: 'C·D',
    description: 'C + D: revise or rejected',
  },
  { key: 'ur', label: 'Under review', color: 'UR', code: 'UR', description: 'Under review' },
  {
    key: 'ns',
    label: 'Not submitted',
    color: 'NS',
    code: 'NS',
    description: 'Not submitted (planned)',
  },
  {
    key: 'etr',
    label: 'Information / terminated',
    color: 'E',
    code: 'E·TR',
    description: 'E + TR',
  },
];

const slices: DonutSlice[] = [
  { label: 'Approved', value: 912, color: 'A', code: 'A', description: 'Approved', share: 0.538 },
  {
    label: 'Approved as noted',
    value: 295,
    color: 'B',
    code: 'B',
    description: 'Approved as noted',
    share: 0.174,
  },
  {
    label: 'Revise and resubmit',
    value: 90,
    color: 'C',
    code: 'C',
    description: 'Revise and resubmit',
    share: 0.053,
  },
  { label: 'Rejected', value: 13, color: 'D', code: 'D', description: 'Rejected', share: 0.008 },
  {
    label: 'For information',
    value: 40,
    color: 'E',
    code: 'E',
    description: 'For information',
    share: 0.024,
  },
  {
    label: 'Under review',
    value: 125,
    color: 'UR',
    code: 'UR',
    description: 'Under review',
    share: 0.074,
  },
  {
    label: 'Not submitted',
    value: 220,
    color: 'NS',
    code: 'NS',
    description: 'Not submitted',
    share: 0.13,
  },
];

export const StatusSplit: Story = {
  render: () => (
    <div className="max-w-md">
      <DonutChart
        title="Status split"
        description="Share of latest submittals by consultant code."
        data={slices}
        shareFormatter={(f) => `${(f * 100).toFixed(1)} %`}
        centre={{ value: '1,695', caption: 'Total' }}
      />
    </div>
  ),
};

/** The Portfolio case that used to render all sand: every slice is coloured by its letter, never by project. */
export const StatusSplitNarrow: Story = {
  render: () => (
    <div className="max-w-xs">
      <DonutChart
        title="Status split"
        description="Narrow card: the list moves below the ring."
        data={slices}
        centre={{ value: '1,695', caption: 'Total' }}
      />
    </div>
  ),
};

const group = (label: string, total: number, shares: number[]) => ({
  label,
  total,
  ...Object.fromEntries(letters.map((s, i) => [s.key, shares[i] ?? 0])),
});

export const StatusByGroupLetters: Story = {
  render: () => (
    <PercentBarChart
      title="Status by group"
      description="Share of each group by consultant code. Hover or focus a bar for the details."
      categoryLabel="Group"
      series={letters}
      data={[
        group('0 General', 120, [0.5, 0.2, 0.08, 0.02, 0.02, 0.1, 0.08]),
        group('1 Structure', 340, [0.55, 0.18, 0.05, 0.01, 0.03, 0.08, 0.1]),
        group('2 Architecture', 410, [0.45, 0.2, 0.07, 0.01, 0.04, 0.1, 0.13]),
        group('3 MEP interface', 90, [0.3, 0.1, 0.2, 0.05, 0.05, 0.1, 0.2]),
      ]}
    />
  ),
};

const category = (i: number) => ({
  label: `${Math.floor(i / 4)}.${String((i % 4) + 1).padStart(2, '0')} Category with a rather long descriptive name ${i + 1}`,
  total: 10 + i * 7,
  ab: 0.5 - i * 0.01,
  cd: 0.1,
  ur: 0.15,
  ns: 0.2,
  etr: 0.05 + i * 0.01,
});

/** 20 rows: the first 12, then "Show all (n)" expands in place. Labels stay on one line; full text in the tooltip and table. */
export const LongListShowAll: Story = {
  render: () => (
    <PercentBarChart
      title="Status by category"
      description="Buckets A·B, C·D, UR, NS and E·TR; every bar totals 100 %."
      categoryLabel="Category"
      series={buckets}
      data={Array.from({ length: 20 }, (_, i) => category(i))}
      sort="total"
    />
  ),
};

/** Rejection rate against the target: bars above it in C, the rest in steel, one dashed line. */
export const RejectionVsTarget: Story = {
  render: () => (
    <BarChart
      title="Rejection vs target"
      description="Revise and rejected share per discipline against the 10 % target."
      horizontal
      sort="value"
      endLabels
      series={[{ key: 'rate', label: 'Revise / rejected', color: 'C', code: 'C·D' }]}
      emphasis={{ above: 'C', below: 'steel' }}
      valueFormatter={(v) => `${v.toFixed(1)} %`}
      target={{ value: 10, label: 'Target 10 %' }}
      data={[
        { label: 'Architecture', rate: 12.4 },
        { label: 'Structure', rate: 6.1 },
        { label: 'Landscape', rate: 14.2 },
        { label: 'Unassigned', rate: 20 },
        { label: 'Interior', rate: 4.8 },
      ]}
    />
  ),
};

/** Two aligned panels on one month axis: counts on top, cumulative approval % below (replaces the dual-axis chart). */
export const MonthlyProgressTwoPanels: Story = {
  render: () => (
    <ProgressChart
      title="Monthly progress"
      description="Submitted and approved per month; cumulative approval % below on the same months."
      bars={[
        { key: 'submitted', label: 'Submitted', color: 'shopDrawings' },
        { key: 'approved', label: 'Approved', color: 'A', code: 'A', description: 'Approved' },
      ]}
      line={{ key: 'cumulative', label: 'Cumulative approval %', color: 'shopDrawings' }}
      data={[
        { label: 'Oct 25', submitted: 12, approved: 3, cumulative: 0.25 },
        { label: 'Nov 25', submitted: 20, approved: 9, cumulative: 0.375 },
        { label: 'Dec 25', submitted: 3, approved: 4, cumulative: null },
        { label: 'Jan 26', submitted: 15, approved: 14, cumulative: 0.52 },
        { label: 'Feb 26', submitted: 31, approved: 22, cumulative: 0.58 },
        { label: 'Mar 26', submitted: 28, approved: 30, cumulative: 0.64 },
      ]}
    />
  ),
};

export const Refetching: Story = {
  render: () => (
    <div className="max-w-md">
      <DonutChart
        title="Status split"
        description="Previous render stays at 60 % opacity while refetching."
        data={slices}
        refetching
      />
    </div>
  ),
};
