import type { Meta, StoryObj } from '@storybook/react-vite';
import { Tabs } from './tabs';

const meta = {
  title: 'Components/Tabs',
  component: Tabs,
  args: {
    label: 'Issues',
    items: [
      {
        id: 'concern',
        label: 'Areas of concern',
        count: 6,
        panel: <p className="text-sm">Areas of concern table</p>,
      },
      {
        id: 'impact',
        label: 'Impact log',
        count: 3,
        panel: <p className="text-sm">Impact log table</p>,
      },
      { id: 'closed', label: 'Closed', disabled: true, panel: null },
    ],
  },
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const StartOnSecond: Story = { args: { defaultValue: 'impact' } };
