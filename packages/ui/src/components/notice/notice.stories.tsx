import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { Notice } from './notice';

const meta = {
  title: 'Components/Notice',
  component: Notice,
  args: { children: 'The running month cannot be closed; it closes on the 1st.' },
} satisfies Meta<typeof Notice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Info: Story = {};
export const WithTitle: Story = {
  args: {
    tone: 'warning',
    title: 'No location in this log',
    children: 'Every row has an empty Location column, so all submittals are under "Not set".',
  },
};
export const WithAction: Story = {
  args: {
    tone: 'danger',
    children: 'The last sync failed.',
    action: (
      <Button variant="tertiary" size="sm">
        Open sync status
      </Button>
    ),
  },
};
export const Success: Story = { args: { tone: 'success', children: 'Everything is up to date.' } };
export const Neutral: Story = { args: { tone: 'neutral', children: 'Times are shown in Asia/Dubai.' } };
