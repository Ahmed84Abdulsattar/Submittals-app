import type { Meta, StoryObj } from '@storybook/react-vite';
import { BarChart } from './bar-chart';
import { DonutChart } from './donut-chart';
import { LineChart } from './line-chart';

const disciplines = [
  { label: 'Architecture', rejected: 12.4, shopDrawings: 520, material: 210 },
  { label: 'Structure', rejected: 6.1, shopDrawings: 310, material: 90 },
  { label: 'Landscape', rejected: 14.2, shopDrawings: 120, material: 80 },
  { label: 'Interior', rejected: 4.8, shopDrawings: 242, material: 123 },
];

const trend = [
  { label: 'Jun', approved: 91.2, rejected: 8.1 },
  { label: 'Jul', approved: 92.8, rejected: 7.4 },
  { label: 'Aug', approved: 94.1, rejected: 6.2 },
  { label: 'Sep', approved: 95.2, rejected: 4.6 },
];

const meta = { title: 'Charts/Brand charts', parameters: { layout: 'padded' } } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Donut: Story = {
  render: () => (
    <div className="max-w-md">
      <DonutChart
        title="Submittals by status"
        description="1,614 approved, 31 revise and resubmit and 50 under review."
        centre={{ value: '1,695', caption: 'Submittals' }}
        data={[
          { label: 'Approved', value: 1614, color: 'approved' },
          { label: 'Revise and resubmit', value: 31, color: 'rejected' },
          { label: 'Under review', value: 50, color: 'underReview' },
        ]}
      />
    </div>
  ),
};

export const GroupedBars: Story = {
  render: () => (
    <BarChart
      title="Shop drawings and material by discipline"
      description="Number of submittals per discipline, split by type."
      categoryLabel="Discipline"
      data={disciplines}
      series={[
        { key: 'shopDrawings', label: 'Shop drawings', color: 'shopDrawings' },
        { key: 'material', label: 'Material', color: 'material' },
      ]}
    />
  ),
};

export const StackedHorizontal: Story = {
  render: () => (
    <BarChart
      horizontal
      stacked
      title="Submittals by discipline"
      description="Stacked by type, disciplines listed down the side."
      categoryLabel="Discipline"
      data={disciplines}
      series={[
        { key: 'shopDrawings', label: 'Shop drawings', color: 'shopDrawings' },
        { key: 'material', label: 'Material', color: 'material' },
      ]}
    />
  ),
};

export const RejectionVersusTarget: Story = {
  render: () => (
    <BarChart
      title="Revise and resubmit rate by discipline"
      description="Percentage of submittals rejected against the 10% project target."
      categoryLabel="Discipline"
      data={disciplines}
      series={[{ key: 'rejected', label: 'Rejected %', color: 'rejected' }]}
      target={{ value: 10, label: 'Target 10%' }}
      valueFormatter={(v) => `${v}%`}
    />
  ),
};

export const Trend: Story = {
  render: () => (
    <LineChart
      title="Approval rate trend"
      description="Monthly approved and rejected share of submittals, with the 10% rejection target."
      categoryLabel="Month"
      data={trend}
      series={[
        { key: 'approved', label: 'Approved %', color: 'approved' },
        { key: 'rejected', label: 'Rejected %', color: 'rejected' },
      ]}
      target={{ value: 10, label: 'Target 10%' }}
      yDomain={[0, 100]}
      valueFormatter={(v) => `${v}%`}
    />
  ),
};

export const LoadingAndEmpty: Story = {
  render: () => (
    <div className="grid gap-4 md:grid-cols-2">
      <BarChart title="Loading" description="Chart is loading." loading data={[]} series={[]} />
      <BarChart title="Empty" description="No rows match the filters." data={[]} series={[]} />
    </div>
  ),
};
