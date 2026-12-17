import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { MultiPick, type MultiPickProps } from './multi-pick';

const options = Array.from({ length: 100 }, (_, i) => ({ value: `p${i}`, hint: `i${100 + i}`, label: `Project number ${i + 1}` }));

/** Holds the choice, so a chip can be added and removed in the story. */
function Controlled(props: MultiPickProps) {
  const [value, setValue] = useState<readonly string[]>(props.value);
  return <MultiPick {...props} value={value} onChange={setValue} />;
}

const meta = {
  title: 'Components/MultiPick',
  component: MultiPick,
  render: (args) => <Controlled {...args} />,
  args: { label: 'Projects', options, value: ['p3', 'p28'], onChange: () => undefined, placeholder: 'Add a project: type a code or name' },
  decorators: [
    (Story) => (
      <div className="w-full max-w-md">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MultiPick>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NothingChosen: Story = { args: { value: [], hint: 'Administrators always see every project.' } };
export const ManyChosen: Story = { args: { value: options.slice(0, 40).map((o) => o.value) } };
export const WithError: Story = { args: { value: [], error: 'Choose at least one project' } };
export const Disabled: Story = { args: { disabled: true } };
