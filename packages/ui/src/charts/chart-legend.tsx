import { createContext, useContext } from 'react';
import { StatusChip } from '../components/status-chip/status-chip';
import { chartColor, chartEdge, type ChartColorKey } from './chart-theme';

export interface LegendItem {
  /** Full text: swatch legends show it; letter legends keep it in the tooltip and accessible name when no description is given. */
  label: string;
  color?: ChartColorKey;
  /** Letters-only entry ("B", "A·B"): shown as a chip instead of the label. */
  code?: string;
  /** Meaning of `code` (tooltip on hover and focus, accessible name). */
  description?: string;
  /** Value shown after the entry (donut legends). */
  value?: string;
  /** Draw a dashed line swatch (target lines) instead of a filled square. */
  dashed?: boolean;
  /** Draw a line with a dot (line series) instead of a filled square. */
  line?: boolean;
}

function Swatch({ item }: { item: LegendItem }) {
  if (item.line) {
    const colour = item.color ? chartColor[item.color] : 'var(--fg)';
    return (
      <span aria-hidden="true" className="relative inline-block h-3 w-5 shrink-0">
        <span
          className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2"
          style={{ background: colour }}
        />
        <span
          className="absolute start-1/2 top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ background: colour }}
        />
      </span>
    );
  }
  if (item.dashed) {
    return (
      <span
        aria-hidden="true"
        className="inline-block w-4 border-t-[1.5px] border-dashed border-fg"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="inline-block size-3 shrink-0 rounded-sm border"
      style={{
        background: item.color ? chartColor[item.color] : undefined,
        borderColor: (item.color && chartEdge(item.color)) || 'var(--line)',
      }}
    />
  );
}

/**
 * v4 (section 14.2 Legends): ChartContainer renders a chart's legend once, in the card header end next to the
 * Chart | Table toggle, 12 / 500 muted on one line: letters as plain text ("A·B · C·D · UR"; the segment letters, the
 * tooltip and the Key carry their meaning), series and target lines with their swatch. `row` is the old chip row.
 */
export const LegendPlacement = createContext<'header' | 'row'>('row');

function HeaderLegend({ items }: { items: readonly LegendItem[] }) {
  const text = items.map((i) => i.code ?? i.label).join(' · ');
  return (
    <ul title={text} className="m-0 flex min-w-0 list-none max-sm:hidden flex-nowrap items-center gap-x-3 overflow-hidden p-0 text-caption font-medium text-fg-muted">
      {items.map((item) => (
        <li key={item.label} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          {!item.code && <Swatch item={item} />}
          <span>{item.code ?? item.label}</span>
          {item.value !== undefined && <span className="tabular-nums">{item.value}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * One row of letter chips under the chart title (wraps to a second row only on phones). Entries without a
 * `code` (series such as Shop Drawings, the target line) keep a swatch and their text, so the key is readable
 * without recolouring tools.
 */
export function ChartLegend({ items }: { items: readonly LegendItem[] }) {
  const placement = useContext(LegendPlacement);
  if (placement === 'header') return <HeaderLegend items={items} />;
  return (
    <ul className="mb-3 flex list-none flex-wrap items-center gap-x-3 gap-y-1.5 p-0 text-sm">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          {item.code ? (
            <StatusChip code={item.code} description={item.description ?? item.label} tooltip />
          ) : (
            <>
              <Swatch item={item} />
              <span>{item.label}</span>
            </>
          )}
          {item.value !== undefined && (
            <span className="font-semibold tabular-nums">{item.value}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
