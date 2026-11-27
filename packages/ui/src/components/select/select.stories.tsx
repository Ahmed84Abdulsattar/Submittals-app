import type { Meta, StoryObj } from '@storybook/react-vite';
import { Select } from './select';

const options = [
  { value: 'ARC', label: 'Architecture' },
  { value: 'STR', label: 'Structure' },
  { value: 'MEC', label: 'Mechanical', disabled: true },
];

const meta = {
  title: 'Components/Select',
  component: Select,
  args: { label: 'Discipline', options },
  decorators: [
    (Story) => (
      <div className="w-full max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithPlaceholder: Story = { args: { placeholder: 'All disciplines' } };
export const WithError: Story = {
  args: { placeholder: 'Choose one', error: 'Choose a discipline' },
};
export const Disabled: Story = { args: { disabled: true } };
