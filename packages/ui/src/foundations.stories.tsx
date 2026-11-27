import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatusChip } from './components/status-chip/status-chip';
import { chartColors, colors, fontSizes, radii, statusCodes, statusPalette } from './tokens';

function Swatch({ name, value }: { name: string; value: string }) {
  return (
    <li className="flex items-center gap-3 text-sm">
      <span
        aria-hidden="true"
        className="size-8 rounded-md border border-line"
        style={{ background: value }}
      />
      <span>
        {name} <span className="text-fg-muted">{value}</span>
      </span>
    </li>
  );
}

const semantic = [
  'bg-page',
  'bg-card',
  'bg-subtle',
  'bg-selected',
  'fg',
  'fg-muted',
  'line',
  'control-border',
  'primary',
  'on-primary',
  'focus',
];
const status = ['status-neutral', 'bg-overlay', 'bg-rail', 'bg-hero', 'bg-hero-tile'];

function StatusPalette() {
  return (
    <section>
      <h2 className="mb-1 text-xl font-semibold">Status palette v2</h2>
      <p className="mb-3 text-sm text-fg-muted">
        One colour per letter, mark / ink on mark / edge, light values (the Theme toolbar switches
        the live chips).
      </p>
      <ul className="grid gap-2 p-0">
        {statusCodes.map((code) => (
          <li key={code} className="flex items-center gap-3 text-sm">
            <StatusChip code={code} description={code} size="md" />
            <span>
              {code}{' '}
              <span className="text-fg-muted">
                {statusPalette.light[code].mark} / ink {statusPalette.light[code].ink} / edge{' '}
                {statusPalette.light[code].edge}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Foundations() {
  return (
    <div className="grid gap-8 text-fg">
      <section>
        <h2 className="mb-3 text-xl font-semibold">Brand colours</h2>
        <ul className="grid gap-2 p-0">
          {Object.entries(colors).map(([k, v]) => (
            <Swatch key={k} name={k} value={v} />
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-1 text-xl font-semibold">Support colours</h2>
        <p className="mb-3 text-sm text-fg-muted">Charts, status badges and infographics only.</p>
        <ul className="grid gap-2 p-0">
          {Object.entries(chartColors).map(([k, v]) => (
            <Swatch key={k} name={k} value={v} />
          ))}
        </ul>
      </section>
      <StatusPalette />
      <section>
        <h2 className="mb-1 text-xl font-semibold">Semantic tokens</h2>
        <p className="mb-3 text-sm text-fg-muted">These change with the Theme toolbar switch.</p>
        <ul className="grid gap-2 p-0">
          {[...semantic, ...status].map((n) => (
            <Swatch key={n} name={n} value={`var(--${n})`} />
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-xl font-semibold">Radius (px)</h2>
        <ul className="flex gap-4 p-0">
          {Object.entries(radii).map(([k, px]) => (
            <li
              key={k}
              style={{ borderRadius: px }}
              className="flex size-16 items-center justify-center border border-control text-xs"
            >
              {k} {px}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-xl font-semibold">Type scale (Poppins 300 to 600)</h2>
        <ul className="grid gap-2 p-0">
          {Object.entries(fontSizes).map(([k, px]) => (
            <li key={k} style={{ fontSize: px }} className="font-medium">
              {k} / {px}px Submittals register
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const meta = { title: 'Foundations/Tokens', component: Foundations } satisfies Meta<
  typeof Foundations
>;

export default meta;
export const Overview: StoryObj<typeof meta> = {};
