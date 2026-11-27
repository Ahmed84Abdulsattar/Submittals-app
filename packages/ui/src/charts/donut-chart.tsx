import { useId, useState } from 'react';
import { StatusChip } from '../components/status-chip/status-chip';
import { cx } from '../lib/cx';
import { ChartContainer, type ChartContainerProps } from './chart-container';
import {
  chartColor,
  chartEdge,
  plainNumber,
  type ValueFormatter,
} from './chart-theme';
import { Ring, type Hover } from './donut-ring';
import type { DonutSlice } from './donut-slice';

export type { DonutSlice };

export interface DonutChartProps extends Pick<
  ChartContainerProps,
  | 'title'
  | 'description'
  | 'loading'
  | 'refetching'
  | 'actions'
  | 'className'
  | 'compact'
  | 'center'
> {
  data: readonly DonutSlice[];
  valueFormatter?: ValueFormatter;
  /** Formats `share` (default "71.2 %"). */
  shareFormatter?: ValueFormatter;
  /** Text in the hole, e.g. { value: "1,695", caption: "Submittals" }. Pass values the API computed. */
  centre?: { value: string; caption: string };
  /** Hide the letter list (default shown: beside the ring when the card is wide, below it otherwise). */
  hideList?: boolean;
  /**
   * Where the letter list goes: auto (default) beside the ring when the card is at least 26rem wide and below it
   * otherwise (measured on the card, not the viewport); side or below force it; hidden removes it.
   */
  legend?: 'auto' | 'side' | 'below' | 'hidden';
}

const LAYOUT = {
  auto: 'flex-col @[26rem]:flex-row @[26rem]:justify-center',
  side: 'flex-row justify-center',
  below: 'flex-col',
  hidden: 'flex-col',
} as const;

const defaultShare: ValueFormatter = (f) => `${(f * 100).toFixed(1)}%`;
const nameOf = (s: DonutSlice) => (s.code ? `${s.code} ${s.description ?? s.label}` : s.label);

function ListItem(props: {
  slice: DonutSlice;
  format: ValueFormatter;
  shareFormat: ValueFormatter;
}) {
  const { slice: s, format, shareFormat } = props;
  const edge = chartEdge(s.color) ?? 'var(--line)';
  return (
    <>
      {s.code ? (
        <StatusChip code={s.code} description={s.description ?? s.label} tooltip />
      ) : (
        <span className="flex items-center gap-2 whitespace-nowrap">
          <span
            aria-hidden="true"
            className="inline-block size-3 shrink-0 rounded-sm border"
            style={{ background: chartColor[s.color], borderColor: edge }}
          />
          {s.label}
        </span>
      )}
      <span className="whitespace-nowrap font-semibold tabular-nums">
        {s.share === undefined ? format(s.value) : shareFormat(s.share)}
      </span>
      {s.share !== undefined && (
        <span className="whitespace-nowrap text-caption tabular-nums text-fg-muted">
          {format(s.value)}
        </span>
      )}
    </>
  );
}

function SliceList(
  props: {
    data: readonly DonutSlice[];
    format: ValueFormatter;
    shareFormat: ValueFormatter;
  } & Hover,
) {
  const { data, active, onActive, ...fmt } = props;
  return (
    <ul
      className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm"
      onPointerLeave={() => onActive(null)}
    >
      {data.map((s, i) => (
        <li
          key={s.label}
          onPointerEnter={() => onActive(i)}
          className={cx(
            'grid grid-cols-[auto_auto_1fr] items-center gap-x-2',
            active !== null && active !== i && 'opacity-60',
          )}
        >
          <ListItem slice={s} {...fmt} />
        </li>
      ))}
    </ul>
  );
}

function Centre({ shown }: { shown: { value: string; caption: string } }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
      <span className="text-2xl font-semibold tabular-nums">{shown.value}</span>
      <span className="max-w-[40%] truncate text-xs text-fg-muted">{shown.caption}</span>
    </div>
  );
}

/** The table twin: code and meaning, value, and the API share when the slices carry one. */
function tableOfSlices(
  data: readonly DonutSlice[],
  format: ValueFormatter,
  shareFormat: ValueFormatter,
) {
  const hasShare = data.some((d) => d.share !== undefined);
  return {
    columns: ['Category', 'Value', ...(hasShare ? ['Share'] : [])],
    rows: data.map((d) => [
      nameOf(d),
      format(d.value),
      ...(hasShare ? [d.share === undefined ? '–' : shareFormat(d.share)] : []),
    ]),
  };
}

/**
 * Share-of-total ring for the status split: arcs with 2 px gaps, letters outside arcs of 18 degrees or more,
 * hover dims the other arcs and shows the slice in the centre, the letter list (percent first, count second)
 * sits beside the ring. The ring sweeps in on first paint only.
 */
export function DonutChart(props: DonutChartProps) {
  const {
    data,
    valueFormatter = plainNumber,
    shareFormatter = defaultShare,
    centre,
    hideList,
    legend = 'auto',
    ...frame
  } = props;
  const maskId = `donut-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [active, setActive] = useState<number | null>(null);
  const slice = active === null ? undefined : data[active];
  const shown = slice
    ? { value: valueFormatter(slice.value), caption: slice.code ?? slice.label }
    : centre;
  const table = tableOfSlices(data, valueFormatter, shareFormatter);
  return (
    <ChartContainer {...frame} plot="auto" skeleton="donut" table={table} empty={data.every((d) => d.value === 0)}>
      <div className="@container">
        <div className={cx('flex items-center gap-4', LAYOUT[legend])}>
          <div className="relative aspect-square w-full max-w-56 shrink-0">
            <Ring data={data} active={active} onActive={setActive} maskId={maskId} />
            {shown && <Centre shown={shown} />}
          </div>
          {!hideList && legend !== 'hidden' && (
            <SliceList
              data={data}
              format={valueFormatter}
              shareFormat={shareFormatter}
              active={active}
              onActive={setActive}
            />
          )}
        </div>
      </div>
    </ChartContainer>
  );
}
