import type { Meta, StoryObj } from '@storybook/react-vite';
import { BarChart } from './bar-chart';
import { DonutChart } from './donut-chart';

const disciplines = [
  { label: 'Architecture', rejected: 12.4, shopDrawings: 520, material: 210 },
  { label: 'Structure', rejected: 6.1, shopDrawings: 310, material: 90 },
  { label: 'Landscape', rejected: 14.2, shopDrawings: 120, material: 80 },
  { label: 'Interior', rejected: 4.8, shopDrawings: 242, material: 123 },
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

export const LoadingAndEmpty: Story = {
  render: () => (
    <div className="grid gap-4 md:grid-cols-2">
      <BarChart title="Loading" description="Chart is loading." loading data={[]} series={[]} />
      <BarChart title="Empty" description="No rows match the filters." data={[]} series={[]} />
    </div>
  ),
};
