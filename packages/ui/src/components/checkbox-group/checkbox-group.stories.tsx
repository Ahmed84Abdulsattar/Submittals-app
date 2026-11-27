import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { CheckboxGroup, type CheckboxGroupProps } from './checkbox-group';

const options = Array.from({ length: 12 }, (_, i) => ({
  value: `B${i + 1}`,
  label: `Building ${i + 1}`,
  disabled: i === 11,
}));

function Controlled(args: CheckboxGroupProps) {
  const [value, setValue] = useState<readonly string[]>(args.value);
  return <CheckboxGroup {...args} value={value} onChange={(next) => setValue(next)} />;
}

const meta = {
  title: 'Components/CheckboxGroup',
  component: CheckboxGroup,
  args: { legend: 'Buildings', options, value: [], onChange: () => undefined },
  render: (args) => <Controlled {...args} />,
} satisfies Meta<typeof CheckboxGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithSelection: Story = {
  args: { value: ['B2', 'B5'], hint: 'Leave empty if none apply' },
};
export const WithError: Story = { args: { error: 'Choose at least one building', required: true } };
export const Disabled: Story = { args: { disabled: true, value: ['B1'] } };
export const FourColumns: Story = { args: { columns: 4 } };
