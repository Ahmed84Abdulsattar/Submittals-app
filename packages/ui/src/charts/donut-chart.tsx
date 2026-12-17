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
  /** Makes the figures of the list clickable: opens the rows of that slice. */
  onOpen?: (slice: DonutSlice) => void;
}

const LAYOUT = {
  auto: 'flex-col @[26rem]:flex-row @[26rem]:justify-center',
  side: 'flex-row justify-center',
  below: 'flex-col',
  hidden: 'flex-col',
} as const;

/**
 * Beside the list the ring gives way (down to 128 px) and the list keeps its width: in a narrow card the counts of the
 * list were cut off at the card edge. Alone on its line the ring keeps its size.
 */
const RING = {
  auto: 'shrink-0 @[26rem]:min-w-32 @[26rem]:shrink',
  side: 'min-w-32 shrink',
  below: 'shrink-0',
  hidden: 'shrink-0',
} as const;

/** A list of more than six entries (all eight codes of the Lists sheet) is set tighter, so it stays as tall as the ring. */
const LONG_LIST = 6;

const defaultShare: ValueFormatter = (f) => `${(f * 100).toFixed(1)}%`;
const nameOf = (s: DonutSlice) => (s.code ? `${s.code} ${s.description ?? s.label}` : s.label);

/** The share of a slice as a button; its hit area is the whole line of the list. */
function OpenFigure({ name, figure, onOpen }: { name: string; figure: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label={name}
      onClick={onOpen}
      className="ui-focus cursor-pointer whitespace-nowrap rounded-sm text-start font-semibold tabular-nums after:absolute after:inset-0 after:content-['']"
    >
      {figure}
    </button>
  );
}

function ListItem(props: {
  slice: DonutSlice;
  format: ValueFormatter;
  shareFormat: ValueFormatter;
  onOpen?: (slice: DonutSlice) => void;
}) {
  const { slice: s, format, shareFormat, onOpen } = props;
  const edge = chartEdge(s.color) ?? 'var(--line)';
  // A code with nothing in it stays in the list (the template lists every code), its figures in the muted zero ink.
  const zero = s.value === 0;
  const figure = s.share === undefined ? format(s.value) : shareFormat(s.share);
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
      {onOpen && !zero ? (
        <OpenFigure name={`${nameOf(s)}: ${s.share === undefined ? figure : `${figure}, ${format(s.value)}`}`} figure={figure} onOpen={() => onOpen(s)} />
      ) : (
        <span className={cx('whitespace-nowrap tabular-nums', zero ? 'text-fg-zero' : 'font-semibold')}>{figure}</span>
      )}
      {s.share !== undefined && (
        <span className={cx('whitespace-nowrap text-caption tabular-nums', zero ? 'text-fg-zero' : 'text-fg-muted')}>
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
    onOpen?: (slice: DonutSlice) => void;
  } & Hover,
) {
  const { data, active, onActive, ...fmt } = props;
  return (
    <ul
      className={cx('m-0 flex shrink-0 list-none flex-col p-0 text-sm', data.length > LONG_LIST ? 'gap-1' : 'gap-1.5')}
      onPointerLeave={() => onActive(null)}
    >
      {data.map((s, i) => (
        <li
          key={s.label}
          data-zero={s.value === 0 || undefined}
          onPointerEnter={() => onActive(i)}
          className={cx(
            'relative grid grid-cols-[auto_auto_1fr] items-center gap-x-2',
            props.onOpen && s.value > 0 && 'rounded-sm hover:bg-hover',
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
      <span className="max-w-[60%] truncate text-xs tracking-tight text-fg-muted">{shown.caption}</span>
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
    onOpen,
    ...frame
  } = props;
  const maskId = `donut-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [active, setActive] = useState<number | null>(null);
  const slice = active === null ? undefined : data[active];
  const shown = slice
    ? { value: valueFormatter(slice.value), caption: slice.code ?? slice.label }
    : centre;
  return (
    <ChartContainer {...frame} plot="auto" skeleton="donut" table={tableOfSlices(data, valueFormatter, shareFormatter)} empty={data.every((d) => d.value === 0)}>
      <div className="@container">
        <div className={cx('flex items-center gap-4', LAYOUT[legend])}>
          <div className={cx('relative aspect-square w-full max-w-56', RING[legend])}>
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
              onOpen={onOpen}
            />
          )}
        </div>
      </div>
    </ChartContainer>
  );
}
