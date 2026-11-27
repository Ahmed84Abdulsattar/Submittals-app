import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { DatePicker } from './date-picker';

const meta = {
  title: 'Components/DatePicker',
  component: DatePicker,
  args: { label: 'Submitted on' },
  decorators: [
    (Story) => (
      <div className="w-full max-w-xs">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DatePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithRange: Story = {
  args: { min: '2026-01-01', max: '2026-12-31', hint: 'Within 2026' },
};
export const WithError: Story = { args: { error: 'Date is required' } };

function ControlledExample(args: Parameters<typeof DatePicker>[0]) {
  const [value, setValue] = useState('2026-09-15');
  return (
    <DatePicker
      {...args}
      value={value}
      onChange={setValue}
      hint={`ISO value: ${value || 'none'}`}
    />
  );
}

export const Controlled: Story = { render: (args) => <ControlledExample {...args} /> };
