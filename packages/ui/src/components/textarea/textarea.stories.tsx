import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Textarea, type TextareaProps } from './textarea';

function Controlled(args: TextareaProps) {
  const [value, setValue] = useState(args.value);
  return (
    <div className="w-full max-w-md">
      <Textarea {...args} value={value} onChange={(e) => setValue(e.target.value)} />
    </div>
  );
}

const meta = {
  title: 'Components/Textarea',
  component: Textarea,
  args: { label: 'Reason', value: '', onChange: () => {} },
  render: (args) => <Controlled {...args} />,
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithHint: Story = { args: { hint: 'Explain why the value is corrected' } };
export const Required: Story = { args: { required: true } };
export const WithCounter: Story = { args: { maxLength: 200, value: 'Typo in the Excel log' } };
export const WithError: Story = { args: { error: 'A reason is required' } };
export const Disabled: Story = { args: { disabled: true, value: 'Locked' } };
