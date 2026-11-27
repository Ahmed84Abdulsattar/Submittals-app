import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from '../card/card';
import { KpiTile } from '../kpi-tile/kpi-tile';
import { Reveal } from './reveal';

const meta = { title: 'Components/Reveal', component: Reveal } satisfies Meta<typeof Reveal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Tiles and cards cascade in; reload the story to replay. Reduced motion shows them at once. */
export const Staggered: Story = {
  args: { children: null },
  render: () => (
    <div className="grid gap-4 sm:grid-cols-3">
      {['Total', 'Approved', 'Under review'].map((label, i) => (
        <Reveal key={label} index={i} className="h-full">
          <KpiTile label={label} value={String(100 * (i + 1))} caption="Example" />
        </Reveal>
      ))}
      <Reveal index={3} className="sm:col-span-3">
        <Card title="Chart card" description="Appears after the tiles.">
          Hover the cards and tiles: 2px lift with a deeper shadow.
        </Card>
      </Reveal>
    </div>
  ),
};
