import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageHero } from '../page-hero/page-hero';
import { Reveal } from '../reveal/reveal';
import { KpiTile } from './kpi-tile';

const meta = {
  title: 'Components/KpiTile/Hero (glass plates)',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const approved = [
  { code: 'A', description: 'Approved' },
  { code: 'B', description: 'Approved as noted' },
];

/**
 * The dashboard hero: six equal plates in the slate tray. Hover a plate for the aqua glare that follows the
 * pointer; the light sweep crosses the panel once per session (reload the tab to see it again).
 */
export const DashboardHero: Story = {
  render: () => (
    <div className="p-4">
      <PageHero title="Dashboard" subtitle="Dubai Police Academy, 2 Towers + Podium">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Reveal className="h-full" step={40} index={0}>
            <KpiTile
              variant="hero"
              label="Total"
              value="1,695"
              countUp={{ to: 1695, format: (n) => Math.round(n).toLocaleString('en-GB') }}
              split={[
                { label: 'SD', value: 1200 },
                { label: 'MS', value: 495 },
              ]}
              className="col-span-2 md:col-span-1"
            />
          </Reveal>
          <Reveal className="h-full" step={40} index={1}>
            <KpiTile
              variant="hero"
              label="Approved"
              codes={approved}
              rate={0.712}
              count={1207}
              base={1695}
              meter="A"
              onClick={() => undefined}
            />
          </Reveal>
          <Reveal className="h-full" step={40} index={2}>
            <KpiTile
              variant="hero"
              label="Under review"
              codes={[{ code: 'UR', description: 'Under review' }]}
              rate={0.074}
              count={125}
              base={1695}
              meter="UR"
            />
          </Reveal>
          <Reveal className="h-full" step={40} index={3}>
            <KpiTile
              variant="hero"
              label="Revise / rejected"
              codes={[
                { code: 'C', description: 'Revise and resubmit' },
                { code: 'D', description: 'Rejected' },
              ]}
              rate={0.061}
              count={103}
              base={1695}
              meter="C"
            />
          </Reveal>
          <Reveal className="h-full" step={40} index={4}>
            <KpiTile
              variant="hero"
              label="Overdue"
              rate={0.043}
              count={12}
              base={280}
              meter="aqua"
              caption="Excel saved 19 Oct 2026, 09:00"
              captionIcon="clock"
            />
          </Reveal>
          <Reveal className="h-full" step={40} index={5}>
            <KpiTile
              variant="hero"
              label="Late vs plan"
              rate={null}
              count={0}
              base={0}
              meter="aqua"
              caption="No planned rows"
            />
          </Reveal>
        </div>
      </PageHero>
    </div>
  ),
};

/** At 360 px: two columns, 28 px figures, the label stays on one line (full text in its title). */
export const Phone: Story = {
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  render: () => (
    <div className="w-90 p-2">
      <div className="ui-on-dark grid grid-cols-2 gap-2 rounded-2xl bg-hero p-2">
        <KpiTile variant="hero" label="Total" value="1,695" className="col-span-2" />
        <KpiTile
          variant="hero"
          label="Approved"
          codes={approved}
          rate={0.712}
          count={1207}
          base={1695}
          meter="A"
        />
        <KpiTile
          variant="hero"
          label="Revise and resubmit"
          codes={[{ code: 'C' }]}
          rate={0.061}
          count={103}
          base={1695}
          meter="C"
        />
      </div>
    </div>
  ),
};

/** Plain card tile (summary strips on light pages such as Subcontractors): no side stripe, a thin meter. */
export const DefaultVariantStrip: Story = {
  render: () => (
    <div className="grid grid-cols-2 gap-3 p-4 md:grid-cols-4">
      <KpiTile label="Total" value="40" caption="Latest rows" />
      <KpiTile label="Approved" codes={approved} rate={0.625} count={25} base={40} meter="A" />
      <KpiTile label="Under review" tone="underReview" rate={0.2} count={8} base={40} meter="UR" />
      <KpiTile
        label="Revise / rejected"
        tone="rejected"
        rate={0.075}
        count={3}
        base={40}
        meter="C"
        caption="Target 10 %"
      />
    </div>
  ),
};
