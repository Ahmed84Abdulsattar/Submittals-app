import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusKey } from './status-key';

const meta = {
  title: 'Components/StatusKey',
  component: StatusKey,
  args: {
    items: [
      { code: 'A', description: 'Approved' },
      { code: 'B', description: 'Approved as noted' },
      { code: 'C', description: 'Revise and resubmit' },
      { code: 'D', description: 'Rejected' },
      { code: 'E', description: 'For information / record' },
      { code: 'TR', description: 'Terminated' },
      { code: 'UR', description: 'Under review' },
      { code: 'NS', description: 'Not submitted (planned)' },
    ],
  },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof StatusKey>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The "Key" link in the dashboard header: letters, colours and meanings. Works by tap, click and keyboard. */
export const Default: Story = {
  render: (args) => (
    <div className="flex justify-end">
      <StatusKey {...args} />
    </div>
  ),
};
