'use client';

import { Fragment, useEffect, useId, useRef, type ReactNode } from 'react';
import { CountOf, DOT, Figure, Skeleton, StatusChip, canAnimateRich, cx, entranceStep, formatRate } from '@innovo/ui';
import { CountHelp } from './count-help';
import { inLens, type Ledger, type LedgerFigure } from './ledger-model';
import { kpiMessages as text } from './messages';
import { Sparkline } from './sparkline';
import type { TileTarget } from './tile-target';

export interface KpiLedgerProps {
  ledger?: Ledger;
  loading?: boolean;
  /** The letters the status lens shows (hovered or pinned); null when no lens is on. */
  lens?: readonly string[] | null;
  /** Hover / focus of a figure's letters (null on leave). */
  onLens?: (codes: readonly string[] | null) => void;
  /** Click / Enter on a figure's letters pins the lens. */
  onPin?: (codes: readonly string[]) => void;
  /** Opens the register on what a figure counts; omit when no register can be opened (portfolio without a project). */
  onOpen?: (target: TileTarget) => void;
  /** hero (dashboards, with the trend sparkline) or light (Progress: smaller figures, no sparkline). */
  variant?: 'hero' | 'light';
  /** The figures of a closed month (ADR-0010): each value carries a 1 px rule; `settle` draws it once (the month seal). */
  frozen?: boolean;
  settle?: boolean;
}

/** "71 of 126": the numbers at 500, "of" at 400 muted (14.2); then the extra parts ("Excel …"). */
function Secondary({ figure }: { figure: LedgerFigure }) {
  if (figure.base === 0) {
    return (
      <span data-testid={`${figure.id}-count`} className="block text-caption text-fg-muted">
        {figure.noBase}
      </span>
    );
  }
  return (
    <span data-testid={`${figure.id}-count`} className="block text-caption text-fg-muted">
      <CountOf value={figure.count} base={figure.base} className="text-fg" />
      {figure.extra.map((part) => (
        <span key={part}>
          {' '}
          <ExtraPart part={part} />
        </span>
      ))}
    </span>
  );
}

/**
 * D54: an extra part ("Excel 19 Oct 2026 · 09:30") sits on its own line. In a narrow column it may break only after a
 * "·", never before one, so no line starts with a stray dot. Screen readers and copy get "12 of 50 (Excel …)".
 */
function ExtraPart({ part }: { part: string }) {
  const pieces = part.split(DOT);
  return (
    <span className="block">
      <span className="sr-only">(</span>
      {pieces.map((piece, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="whitespace-nowrap">{i < pieces.length - 1 ? `${piece}${DOT.trimEnd()}` : piece}</span>
        </Fragment>
      ))}
      <span className="sr-only">)</span>
    </span>
  );
}

interface LensProps extends Pick<KpiLedgerProps, 'lens' | 'onLens' | 'onPin'> {
  figure: LedgerFigure;
}

/** The figure's letters as one control: hover or focus lights the lens, click or Enter pins it (14.3 status lens). */
function LensChips({ figure, lens, onLens, onPin }: LensProps) {
  if (figure.codes.length === 0) return null;
  const codes = figure.codes.map((c) => c.code);
  const pinned = inLens(figure, lens ?? null);
  // A space between the chips: the visible text is "A B", not "AB", and the button's name starts with it (WCAG 2.5.3).
  const chips = figure.codes.map((c, i) => (
    <Fragment key={c.code}>
      {i > 0 && ' '}
      <StatusChip code={c.code} description={c.description} size="sm" />
    </Fragment>
  ));
  // Without a lens on the page (Progress) the letters are plain text, not a button that does nothing.
  if (!onLens && !onPin) return <span className="inline-flex shrink-0 items-center gap-1 p-1">{chips}</span>;
  return (
    <button
      type="button"
      aria-label={text.lensOf(codes.join(' '))}
      aria-pressed={pinned}
      onPointerEnter={() => onLens?.(codes)}
      onPointerLeave={() => onLens?.(null)}
      onFocus={() => onLens?.(codes)}
      onBlur={() => onLens?.(null)}
      onClick={() => onPin?.(codes)}
      className="ui-focus ui-press relative z-10 inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full p-1 hover:bg-hover"
    >
      {chips}
    </button>
  );
}

/** Lead figure 64 / 600, the others 40 / 600 (14.3). */
const LEAD_FIGURE = 'text-[4rem] leading-[4rem]';
const COLUMN_FIGURE = 'text-[2.5rem] leading-[2.75rem]';
/** Light ledger (Progress): lead 48 / 600, the others 32 / 600. */
const LIGHT_LEAD = 'text-[3rem] leading-[3.25rem]';
const LIGHT_COLUMN = 'text-[2rem] leading-[2.5rem]';

function figureSize(lead: boolean | undefined, light: boolean): string {
  if (light) return lead ? LIGHT_LEAD : LIGHT_COLUMN;
  return lead ? LEAD_FIGURE : COLUMN_FIGURE;
}

/** `--ease-out-expo` as a literal (the Web Animations API does not read custom properties). */
const EASE_OUT_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';

/** The 1 px rule under a frozen value; when settling it draws from the start edge (360 ms expo, skipped when reduced). */
function FrozenRule({ settle }: { settle?: boolean }) {
  const rule = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = rule.current;
    if (!settle || !el || !canAnimateRich() || typeof el.animate !== 'function') return;
    el.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 360, delay: 360, easing: EASE_OUT_EXPO, fill: 'backwards' });
  }, [settle]);
  return <span ref={rule} aria-hidden="true" data-frozen-rule="" className="mt-0.5 block h-px w-full origin-left bg-current opacity-40" />;
}

/** Phones: lead on its own row, then 2 x 2; tablets: lead, then 4 in a row; desktop: 4 + 2 x 4 of 12 columns. */
const LEAD_SPAN = 'col-span-2 border-b border-(--kpi-rule) md:col-span-4 lg:col-span-4 lg:border-b-0';
/** -1 px start margin: the divider of a row's first column slips under the band's clipped edge. */
const REST_SPAN = '-ms-px border-s border-(--kpi-rule) [&:nth-child(n+4)]:border-t md:col-span-1 md:[&:nth-child(n+4)]:border-t-0 lg:col-span-2';

interface ColumnProps extends KpiLedgerProps {
  figure: LedgerFigure;
  lead?: boolean;
  foot?: ReactNode;
}

/** The value, a stretched button when the figure opens the register (its after-element covers the column). */
function Value({ figure, lead, onOpen, variant, frozen, settle }: ColumnProps) {
  const value = (
    <span className="inline-block">
      <span data-testid={`${figure.id}-value`} className={cx('block whitespace-nowrap font-semibold tracking-[-0.025em]', figureSize(lead, variant === 'light'))}>
        <Figure value={figure.rate} format="percent" animate="roll" unitClassName="ms-[0.04em] text-[0.45em] font-medium text-fg-muted" />
      </span>
      {frozen && <FrozenRule settle={settle} />}
    </span>
  );
  const target = figure.open;
  if (!onOpen || !target) return value;
  return (
    <button
      type="button"
      // An explicit name ("Approved 62.5%"), not aria-labelledby: it must not depend on how the rolling digits are built.
      aria-label={`${figure.label} ${formatRate(figure.rate)}`}
      title={text.openFigure(figure.label)}
      onClick={() => onOpen(target)}
      className="ui-focus block cursor-pointer text-start after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
    >
      {value}
    </button>
  );
}

/** The column head: the label and its "How is this counted?" button. */
function ColumnHead({ figure, labelId, onOpen }: { figure: ColumnProps['figure']; labelId: string; onOpen?: () => void }) {
  return (
    <div className="flex min-h-7 min-w-0 items-center gap-1.5">
      <span id={labelId} className="whitespace-nowrap text-caption font-medium text-fg-muted">
        {figure.label}
      </span>
      <CountHelp label={figure.label} help={figure.help} onOpen={onOpen} />
    </div>
  );
}

function Column(props: ColumnProps) {
  const { figure, lead, lens, loading, onOpen, foot } = props;
  const labelId = useId();
  const dimmed = lens != null && !inLens(figure, lens);
  const clickable = Boolean(onOpen && figure.open);
  return (
    <div
      data-testid={figure.id}
      data-lens={lens == null ? undefined : dimmed ? 'out' : 'in'}
      className={cx(
        // Subgrid (4 rows: head, value, count, foot): a head that wraps lines up every value in the band row.
        'ui-ledger-col relative row-span-4 grid min-w-0 grid-rows-subgrid gap-y-1 p-4 transition-[background-color,opacity] duration-(--motion-hover) sm:p-5',
        lead ? LEAD_SPAN : REST_SPAN,
        clickable && 'hover:bg-hover',
        dimmed && 'opacity-72',
      )}
    >
      {/* Design review P1: the letters left the head row (in the 2-of-12 columns they wrapped onto a second head line
          pushed to the end, so every column's head had a different shape): value row first, count line elsewhere. */}
      <ColumnHead figure={figure} labelId={labelId} onOpen={clickable && figure.open ? () => onOpen?.(figure.open as TileTarget) : undefined} />
      {loading ? (
        <Skeleton className={cx('my-1', lead ? 'h-16 w-40' : 'h-10 w-24')} />
      ) : (
        <div className="flex min-w-0 items-center justify-between gap-x-2">
          <Value {...props} />
          {lead && <LensChips {...props} />}
        </div>
      )}
      {/* The 2-of-12 columns are too narrow for "30.0%" and two letters: there they end the count line ("6 of 20  C D"). */}
      {loading ? (
        <span />
      ) : (
        <div className="flex min-w-0 items-start justify-between gap-x-2">
          <Secondary figure={figure} />
          {!lead && <LensChips {...props} />}
        </div>
      )}
      {foot ? <div className="self-end pt-3">{foot}</div> : <span aria-hidden="true" />}
    </div>
  );
}

/**
 * The asymmetric KPI ledger of the dashboards (docs/design/v2-direction.md 14.3), feature-side stand-in until the
 * designer's KpiLedger lands in packages/ui: Approved leads (4 of 12 columns, 64 px figure, sparkline foot), then
 * Under review, Revise / rejected, Overdue and Late vs plan (2 each, 40 px), hairline-divided on one glass band.
 */
export function KpiLedger(props: KpiLedgerProps) {
  const { ledger, loading, variant = 'hero', frozen } = props;
  if (!ledger) return <LedgerSkeleton />;
  const light = variant === 'light';
  return (
    <section
      {...(light ? {} : entranceStep('primary'))}
      aria-label={frozen ? `${text.label}, ${text.frozen.toLowerCase()}` : text.label}
      aria-busy={loading || undefined}
      data-testid={light ? 'kpi-ledger' : 'kpi-hero'}
      data-frozen={frozen ? '' : undefined}
      className="glass-kpi grid grid-cols-2 overflow-hidden rounded-card md:grid-cols-4 lg:grid-cols-12"
    >
      <Column {...props} figure={ledger.lead} lead foot={light ? undefined : <Sparkline values={ledger.trend} />} />
      {ledger.rest.map((figure) => (
        <Column key={figure.id} {...props} figure={figure} />
      ))}
    </section>
  );
}

/** The ledger's own skeleton (14.4.6): the same columns with digit-slot blocks. */
export function LedgerSkeleton() {
  return (
    <section aria-label={text.label} aria-busy="true" data-testid="kpi-hero" className="glass-kpi grid grid-cols-2 overflow-hidden rounded-card md:grid-cols-4 lg:grid-cols-12">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className={cx('flex flex-col gap-2 p-5', i === 0 ? LEAD_SPAN : REST_SPAN)}>
          <Skeleton className="h-4 w-24" />
          <Skeleton className={i === 0 ? 'h-16 w-40' : 'h-10 w-24'} />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </section>
  );
}
