import type { Meta, StoryObj } from '@storybook/react-vite';
import { statusB, statusC, statusUR } from '../../stories/fixtures';
import { Badge } from './badge';

const meta = {
  title: 'Components/Badge',
  component: Badge,
  args: { status: statusB },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Approved: Story = {};
export const ReviseAndResubmit: Story = { args: { status: statusC } };
export const UnderReview: Story = { args: { status: statusUR } };
export const CodeOnly: Story = { args: { display: 'code' } };
export const LabelOnly: Story = { args: { display: 'label' } };

/** Status codes and labels are project data; any descriptor works as long as it has a tone. */
export const CustomProjectCodes: Story = {
  args: { status: { code: 'AN', label: 'Approved as noted', tone: 'approved' } },
};

export const AllTones: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3">
      <Badge status={statusB} />
      <Badge status={statusC} />
      <Badge status={statusUR} />
      <Badge status={{ code: 'N/A', label: 'Not applicable', tone: 'neutral' }} />
    </div>
  ),
};
