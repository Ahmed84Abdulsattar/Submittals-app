import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { KpiTile } from '../kpi-tile/kpi-tile';
import { PageHero } from './page-hero';

const meta = {
  title: 'Components/PageHero',
  component: PageHero,
  args: { title: 'Dashboard', subtitle: 'Dubai Police Academy, 2 Towers + Podium' },
} satisfies Meta<typeof PageHero>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};

export const WithTiles: Story = {
  args: {
    actions: <Button variant="secondary">Export</Button>,
    children: (
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiTile variant="hero" label="Total" value="1,695" caption="Submittals in the log" />
        <KpiTile
          variant="hero"
          label="Approved"
          rate={0.712}
          count={1207}
          base={1695}
          meter="A"
          codes={[{ code: 'A' }, { code: 'B' }]}
        />
        <KpiTile
          variant="hero"
          label="Under review"
          rate={0.074}
          count={125}
          base={1695}
          meter="UR"
          codes={[{ code: 'UR' }]}
        />
      </div>
    ),
  },
};
