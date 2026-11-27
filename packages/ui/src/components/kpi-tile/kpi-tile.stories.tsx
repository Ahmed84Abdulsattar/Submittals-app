import type { Meta, StoryObj } from '@storybook/react-vite';
import { KpiTile } from './kpi-tile';

const meta = {
  title: 'Components/KpiTile',
  component: KpiTile,
  args: { label: 'Total submittals', value: '1,695', className: 'w-64' },
} satisfies Meta<typeof KpiTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {};
export const Approved: Story = {
  args: { label: 'Approved', value: '1,614', tone: 'approved', caption: '95.2% of submitted' },
};
export const Rejected: Story = {
  args: {
    label: 'Revise and resubmit',
    value: '31',
    tone: 'rejected',
    caption: 'Target below 10%',
  },
};
export const UnderReview: Story = {
  args: { label: 'Under review', value: '50', tone: 'underReview' },
};
export const Clickable: Story = {
  args: { tone: 'approved', label: 'Approved', value: '1,614', onClick: () => undefined },
};
export const Loading: Story = { args: { loading: true } };

export const DashboardRow: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <KpiTile label="Total" value="1,695" />
      <KpiTile label="Submitted" value="1,695" caption="Every log row counts" />
      <KpiTile label="Approved" value="1,614" tone="approved" />
      <KpiTile label="Rejected" value="31" tone="rejected" />
      <KpiTile label="Approved rate" value="95.2%" tone="approved" />
      <KpiTile label="Under review" value="50" tone="underReview" />
    </div>
  ),
};

/** Counts up from 0 on mount and ends on exactly the formatted API value. Hover to see the lift. */
export const CountUp: Story = {
  args: {
    label: 'Approved',
    value: '1,614',
    tone: 'approved',
    caption: 'Status B',
    countUp: { to: 1614, format: (n) => Math.round(n).toLocaleString('en-US') },
  },
};

/** Summary variant: percentage first and large, count as secondary text. Total stays a plain count. */
export const SummaryRow: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <KpiTile label="Total" value="40" caption="Latest rows" />
      <KpiTile label="Approved" rate={0.625} count={25} base={40} tone="approved" caption="A + B" />
      <KpiTile
        label="Under review"
        rate={0.2}
        count={8}
        base={40}
        tone="underReview"
        caption="UR"
      />
      <KpiTile
        label="Revise / rejected"
        rate={0.075}
        count={3}
        base={40}
        tone="rejected"
        caption="Target 10 %"
      />
      <KpiTile
        label="Late vs plan"
        rate={null}
        count={0}
        base={0}
        tone="notSubmitted"
        caption="No unsubmitted rows"
      />
    </div>
  ),
};
