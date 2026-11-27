import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { EmptyState } from './empty-state';

const meta = {
  title: 'Components/EmptyState',
  component: EmptyState,
  args: {
    title: 'No submittals yet',
    description: 'Import the engineering log to fill the register.',
    action: <Button>Import Excel file</Button>,
  },
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Brand rule: only one concentric-circle graphic shows at a time, so a second EmptyState drops it. */
export const Default: Story = {};
export const NoGraphic: Story = {
  args: {
    graphic: false,
    title: 'No results',
    description: 'Clear the filters to see all rows.',
    action: undefined,
  },
};
