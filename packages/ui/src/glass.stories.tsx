import type { Meta, StoryObj } from '@storybook/react-vite';
import { Aura } from './components/aura/aura';
import { Button } from './components/button/button';
import { Card } from './components/card/card';
import { KpiTile } from './components/kpi-tile/kpi-tile';
import { PageHero } from './components/page-hero/page-hero';
import { SegmentedControl } from './components/segmented-control/segmented-control';
import { Tabs } from './components/tabs/tabs';

const meta = {
  title: 'Foundations/Glass (v2.1)',
  parameters: { layout: 'fullscreen', a11y: { test: 'error' } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Scene() {
  return (
    <div className="relative min-h-[560px] p-8">
      <Aura />
      <PageHero title="Dashboard" subtitle="Smoked glass hero over the aura">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <KpiTile variant="hero" label="Total" value="1,695" />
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
      </PageHero>
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <Card title="Content glass" description="Translucent paper over the aura, no blur.">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Tertiary</Button>
            <SegmentedControl
              label="Log"
              defaultValue="both"
              options={[
                { value: 'sd', label: 'SD' },
                { value: 'ms', label: 'MS' },
                { value: 'both', label: 'Both' },
              ]}
            />
          </div>
        </Card>
        <Card title="Pill tabs">
          <Tabs
            label="Demo"
            items={[
              { id: 'a', label: 'Overview', panel: 'Overview panel' },
              { id: 'b', label: 'Detail', panel: 'Detail panel' },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}

/** Light and dark follow the Theme toolbar. Three materials: chrome (hero), overlay, content. */
export const Materials: Story = { render: () => <Scene /> };

/**
 * The opaque fallback (no backdrop-filter, prefers-reduced-transparency, forced colors): every glass token becomes its
 * solid value and the aura is hidden. The UI must read the same. `.ui-no-glass` forces it for review.
 */
export const OpaqueFallback: Story = {
  render: () => (
    <div className="ui-no-glass">
      <Scene />
    </div>
  ),
};
