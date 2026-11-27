import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { Card } from './card';

const meta = {
  title: 'Components/Card',
  component: Card,
  args: { title: 'Submittal summary', description: 'September 2026' },
  decorators: [
    (Story) => (
      <div className="w-full max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { children: <p className="text-sm">1,695 submittals in the register.</p> },
};
export const WithActions: Story = {
  args: {
    actions: (
      <Button size="sm" variant="secondary">
        Export
      </Button>
    ),
    children: <p className="text-sm">Card body</p>,
  },
};
export const Untitled: Story = {
  args: { title: undefined, description: undefined, children: 'Plain surface' },
};
