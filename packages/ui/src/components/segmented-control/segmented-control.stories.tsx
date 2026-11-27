import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { SegmentedControl } from './segmented-control';

const meta = {
  title: 'Components/SegmentedControl',
  component: SegmentedControl,
  args: {
    label: 'Log',
    options: [
      { value: 'sd', label: 'Shop drawings' },
      { value: 'ms', label: 'Material' },
      { value: 'both', label: 'Both' },
    ],
    defaultValue: 'both',
  },
} satisfies Meta<typeof SegmentedControl>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pill track, white thumb that slides on a 260 ms spring (transform only). Arrows, Home and End move and select. */
export const Default: Story = {};
export const Small: Story = { args: { size: 'sm' } };
export const FullWidth: Story = { args: { fullWidth: true } };

function Controlled() {
  const [value, setValue] = useState('sd');
  return (
    <div className="grid gap-2">
      <SegmentedControl
        label="Log"
        value={value}
        onValueChange={setValue}
        options={[
          { value: 'sd', label: 'SD' },
          { value: 'ms', label: 'MS' },
          { value: 'both', label: 'Both' },
        ]}
      />
      <p className="text-sm text-fg-muted">Selected: {value}</p>
    </div>
  );
}
export const ControlledExample: Story = { render: () => <Controlled /> };
