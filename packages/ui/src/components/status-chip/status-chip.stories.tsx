import type { Meta, StoryObj } from '@storybook/react-vite';
import { statusCodes } from '../../tokens';
import { StatusChip } from './status-chip';

const meaning: Record<string, string> = {
  A: 'Approved',
  B: 'Approved as noted',
  C: 'Revise and resubmit',
  D: 'Rejected',
  E: 'For information / record',
  UR: 'Under review',
  NS: 'Not submitted (planned)',
  TR: 'Terminated',
};

const meta = {
  title: 'Components/StatusChip',
  component: StatusChip,
  args: { code: 'B', description: 'Approved as noted' },
} satisfies Meta<typeof StatusChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Single: Story = {};

/** Letters only; the meaning is the tooltip (hover or focus), the title and the accessible name. Toggle the theme to check both. */
export const AllStatuses: Story = {
  render: () => (
    <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
      {statusCodes.map((code) => (
        <li key={code}>
          <StatusChip code={code} description={meaning[code]} tooltip size="md" />
        </li>
      ))}
    </ul>
  ),
};

/** Bucket labels reuse the letter colours (A·B = A, C·D = C, E·TR = E). */
export const Buckets: Story = {
  render: () => (
    <ul className="m-0 flex list-none flex-wrap gap-3 p-0">
      {['A·B', 'C·D', 'UR', 'NS', 'E·TR'].map((code) => (
        <li key={code}>
          <StatusChip code={code} description={`Bucket ${code}`} />
        </li>
      ))}
    </ul>
  ),
};

/** On the slate hero and rail the dark palette applies through .ui-on-dark, in either theme. */
export const OnDarkPanel: Story = {
  render: () => (
    <div className="ui-on-dark flex gap-3 rounded-xl bg-hero p-4">
      {statusCodes.map((code) => (
        <StatusChip key={code} code={code} description={meaning[code]} tooltip />
      ))}
    </div>
  ),
};

/** A code that is not in the palette: grey "?" chip and a console warning; never a fallback colour. */
export const Unknown: Story = { args: { code: 'ZZ', description: undefined } };
