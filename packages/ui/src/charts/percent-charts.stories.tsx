import type { Meta, StoryObj } from '@storybook/react-vite';
import { BarChart } from './bar-chart';
import { PercentBarChart } from './percent-bar-chart';
import { ProgressChart } from './progress-chart';

const meta = { title: 'Charts/Summary charts', parameters: { layout: 'padded' } } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Fractions and counts arrive from the API; the chart only draws and formats them. */
export const PercentStackedByDiscipline: Story = {
  render: () => (
    <PercentBarChart
      title="Status by discipline"
      description="Approved, under review and revise shares of each discipline; the count of each bar is in brackets."
      categoryLabel="Discipline"
      series={[
        { key: 'approved', label: 'Approved', color: 'approved' },
        { key: 'underReview', label: 'Under review', color: 'underReview' },
        { key: 'revise', label: 'Revise / rejected', color: 'rejected' },
      ]}
      data={[
        { label: 'Architecture', approved: 0.625, underReview: 0.2, revise: 0.075, total: 40 },
        { label: 'Structure', approved: 0.71, underReview: 0.12, revise: 0.1, total: 52 },
        { label: 'Landscape', approved: 0.5, underReview: 0.3, revise: 0.2, total: 10 },
        { label: 'Interior', approved: 0.81, underReview: 0.09, revise: 0.04, total: 120 },
      ]}
    />
  ),
};

export const MonthlyProgress: Story = {
  render: () => (
    <ProgressChart
      title="Monthly progress"
      description="Submitted and approved per month as counts; cumulative approval percentage as a line."
      bars={[
        { key: 'submitted', label: 'Submitted', color: 'sky' },
        { key: 'approved', label: 'Approved', color: 'approved' },
      ]}
      line={{ key: 'cumulative', label: 'Cumulative approval %', color: 'shopDrawings' }}
      data={[
        { label: 'Oct 2025', submitted: 12, approved: 3, cumulative: 0.25 },
        { label: 'Nov 2025', submitted: 20, approved: 9, cumulative: 0.375 },
        { label: 'Dec 2025', submitted: 3, approved: 4, cumulative: 0.4 },
        { label: 'Jan 2026', submitted: 15, approved: 14, cumulative: 0.52 },
      ]}
    />
  ),
};

/** Rejection rate per discipline against the project's target (from project settings). */
export const RejectionWithTarget: Story = {
  render: () => (
    <BarChart
      title="Rejection rate by discipline"
      description="Revise and rejected share against the project target."
      series={[{ key: 'rate', label: 'Revise / rejected', color: 'rejected' }]}
      valueFormatter={(v) => `${v.toFixed(1)} %`}
      target={{ value: 10, label: 'Target 10 %' }}
      data={[
        { label: 'Architecture', rate: 12.4 },
        { label: 'Structure', rate: 6.1 },
        { label: 'Landscape', rate: 14.2 },
      ]}
    />
  ),
};
