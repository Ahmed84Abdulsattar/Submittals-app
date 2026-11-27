import type { Meta, StoryObj } from '@storybook/react-vite';
import { Input } from './input';

const meta = {
  title: 'Components/Input',
  component: Input,
  args: { label: 'Reference' },
  decorators: [
    (Story) => (
      <div className="w-full max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { placeholder: 'I128-SD-001' } };
export const WithHint: Story = { args: { hint: 'As written on the transmittal' } };
export const Required: Story = { args: { required: true } };
export const WithError: Story = { args: { error: 'Reference is required', defaultValue: '' } };
export const Search: Story = {
  args: {
    label: 'Search',
    hideLabel: true,
    type: 'search',
    icon: 'search',
    placeholder: 'Search title or reference',
  },
};
export const Disabled: Story = { args: { disabled: true, defaultValue: 'Locked' } };
