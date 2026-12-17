import { useState, type CSSProperties } from 'react';
import { StatusChip } from '../components/status-chip/status-chip';
import { Tooltip } from '../components/tooltip/tooltip';
import { cx } from '../lib/cx';
import { formatCount } from '../lib/format';
import { inLens, lettersOf, useStatusLens } from '../lib/status-lens';
import {
  chartColor,
  chartEdge,
  chartInk,
  type ChartTarget,
  type ValueFormatter,
} from './chart-theme';
import type { PercentSegment } from './percent-bar-data';

/** A letter is drawn inside a segment only when the segment is at least this wide in px. */
export const MIN_LETTER_WIDTH = 28;

/** Where the category name sits: beside the bar when the card is wide, above it otherwise (container width, not viewport). */
export type PercentLabels = 'auto' | 'above';

/**
 * Label column: 36 % of the card, at least 7.5rem and at most 17rem (audit 2026-11-23 P1: the fixed 120 / 176 px column
 * cut "0. General & Preliminaries" and "2.01 Curtain Wall, Windows & Glazing" while the bars ran 800 px wide).
 */
const GRID = {
  auto: 'grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-x-3 @[28rem]:grid-cols-[minmax(7.5rem,min(36%,17rem))_minmax(0,1fr)_3rem]',
  above: 'grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-x-3',
} as const;

export const rowGrid = (labels: PercentLabels) => GRID[labels];

export const labelSpan = (labels: PercentLabels) =>
  labels === 'auto' ? 'col-span-2 @[28rem]:col-span-1' : 'col-span-2';

/** Vertical hairlines at 0 / 25 / 50 / 75 / 100 %: solid, never dashed. */
const gridlines: CSSProperties = {
  backgroundImage: 'linear-gradient(to right, var(--line) 1px, transparent 1px)',
  backgroundSize: '25% 100%',
};

interface SegmentTipProps {
  segment: PercentSegment;
  format: ValueFormatter;
}

function SegmentTip({ segment, format }: SegmentTipProps) {
  const { series, fraction, count } = segment;
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      {series.code && <StatusChip code={series.code} />}
      <span>{series.description ?? series.label}</span>
      <span className="font-semibold tabular-nums">
        {count === undefined ? '' : `${formatCount(count)} · `}
        {format(fraction)}
      </span>
    </span>
  );
}

function BarTip({ segments, format }: { segments: PercentSegment[]; format: ValueFormatter }) {
  return (
    <span className="flex flex-col gap-1">
      {segments.map((s) => (
        <SegmentTip key={s.series.key} segment={s} format={format} />
      ))}
    </span>
  );
}

export interface PercentRowProps {
  label: string;
  total: number;
  segments: PercentSegment[];
  /** Width in px of the plot column, 0 until measured (no letters are drawn then). */
  plotWidth: number;
  index: number;
  format: ValueFormatter;
  target?: ChartTarget;
  labels: PercentLabels;
  /** Opens the rows behind the bar. */
  onOpen?: () => void;
}

function Segment(props: {
  segment: PercentSegment;
  /** hover: another segment of this bar is hovered (40 %); lens: the page's status lens excludes it (24 %). */
  dimmed: 'hover' | 'lens' | false;
  showLetter: boolean;
  onEnter: () => void;
}) {
  const { series, fraction } = props.segment;
  const edge = chartEdge(series.color);
  const style: CSSProperties = {
    flexGrow: fraction,
    flexBasis: 0,
    background: chartColor[series.color],
    color: chartInk[series.color] ?? 'var(--fg)',
    boxShadow: edge ? `inset 0 0 0 1px ${edge}` : undefined,
  };
  return (
    <span
      aria-hidden="true"
      onPointerMove={props.onEnter}
      style={style}
      className={cx(
        'ui-seg inline-flex min-w-0 items-center justify-center overflow-hidden rounded-[2px] text-chip font-semibold first:rounded-s-sm last:rounded-e-sm',
        props.dimmed === 'hover' && 'opacity-40',
        props.dimmed === 'lens' && 'ui-lens-out',
      )}
    >
      {/* Drawn by CSS, not DOM text: the letters repeat the bar's name ("Architecture: A·B 62.5%, …"), and as text
          they would be a visible label "A·BURC·D" the name does not contain (WCAG 2.5.3, axe label-content-name-mismatch). */}
      {props.showLetter && (
        <span data-letter={series.code ?? ''} className="ui-letter-in before:content-[attr(data-letter)]" />
      )}
    </span>
  );
}

function summary(label: string, segments: PercentSegment[], total: number, f: ValueFormatter) {
  const parts = segments.map((s) => `${s.series.code ?? s.series.label} ${f(s.fraction)}`);
  return `${label}: ${parts.join(', ') || 'no data'}, total ${formatCount(total)}`;
}

interface TrackProps {
  label: string;
  total: number;
  segments: PercentSegment[];
  plotWidth: number;
  index: number;
  format: ValueFormatter;
  target?: ChartTarget;
  active: string | null;
  onActive: (key: string | null) => void;
  onOpen?: () => void;
}

/** Lens first (24 %), then the local hover (40 %). */
function dimOf(s: PercentSegment, active: string | null, lens: readonly string[] | null): 'hover' | 'lens' | false {
  if (!inLens(lens, s.series.code)) return 'lens';
  return active !== null && active !== s.series.key && !lens ? 'hover' : false;
}

/** The focusable bar: stacked segments with 2 px gaps, a dashed target line when there is one. */
function BarTrack(p: TrackProps) {
  const rest = Math.max(0, 1 - p.segments.reduce((sum, s) => sum + s.fraction, 0));
  // v4: rows 24 ms apart, capped at 240 ms.
  const delay = { '--ui-delay': `${Math.min(p.index * 24, 240)}ms` } as CSSProperties;
  const lens = useStatusLens();
  const dim = (s: PercentSegment) => dimOf(s, p.active, lens?.lens ?? null);
  const enter = (s: PercentSegment) => {
    if (p.active === s.series.key) return;
    p.onActive(s.series.key);
    if (s.series.code) lens?.hover(lettersOf(s.series.code));
  };
  return (
    <button
      type="button"
      aria-label={summary(p.label, p.segments, p.total, p.format)}
      onClick={p.onOpen}
      onMouseLeave={() => {
        p.onActive(null);
        lens?.hover(null);
      }}
      style={gridlines}
      className={cx('ui-focus relative flex min-h-6 w-full items-center py-0.5 shadow-[inset_-1px_0_0_var(--line)]', p.onOpen && 'cursor-pointer')}
    >
      <span style={delay} className="ui-wipe flex h-4 w-full gap-0.5 sm:h-5">
        {p.segments.map((s) => (
          <Segment
            key={s.series.key}
            segment={s}
            dimmed={dim(s)}
            showLetter={Boolean(s.series.code) && s.fraction * p.plotWidth >= MIN_LETTER_WIDTH}
            onEnter={() => enter(s)}
          />
        ))}
        {rest > 0 && <span aria-hidden="true" style={{ flexGrow: rest, flexBasis: 0 }} />}
      </span>
      {p.target && <TargetMark value={p.target.value} />}
    </button>
  );
}

function TargetMark({ value }: { value: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ insetInlineStart: `${value * 100}%` }}
      className="absolute inset-y-0 border-s-[1.5px] border-dashed border-fg"
    />
  );
}

const CLAMP_2 = { WebkitLineClamp: 2, lineClamp: 2 } as CSSProperties;

/** One 100 % bar: name, the stacked segments (2 px gaps, 4 px at the ends) and the count at the bar end. */
export function PercentRow(props: PercentRowProps) {
  const { label, total, segments, format } = props;
  const [active, setActive] = useState<string | null>(null);
  const shown = segments.find((s) => s.series.key === active);
  const tip = shown ? (
    <SegmentTip segment={shown} format={format} />
  ) : (
    <BarTip {...{ segments, format }} />
  );
  return (
    <div role="listitem" className={cx(GRID[props.labels], 'py-0.5', props.onOpen && 'rounded-sm hover:bg-hover')}>
      {/* D54: beside the bar a long name wraps to 2 lines (then ellipsis) instead of cutting at one, so long category
          names can sit beside their bars like the disciplines next to them (one label placement per row of cards). */}
      <span
        title={label}
        style={props.labels === 'auto' ? CLAMP_2 : undefined}
        className={cx(labelSpan(props.labels), 'text-sm', props.labels === 'auto' ? 'ui-clamp leading-5' : 'truncate')}
      >
        {label}
      </span>
      <Tooltip className="block min-w-0" delay={100} content={tip}>
        <BarTrack {...props} active={active} onActive={setActive} />
      </Tooltip>
      <span className="text-end text-xs tabular-nums text-fg-muted">{formatCount(total)}</span>
    </div>
  );
}
