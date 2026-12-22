'use client';

import { Fragment, useEffect, useId, useRef, type ReactNode } from 'react';
import { CountOf, DOT, Figure, Skeleton, StatusChip, canAnimateRich, cx, formatRate } from '@innovo/ui';
import { CountHelp } from './count-help';
import type { Ledger, LedgerFigure } from './ledger-model';
import { kpiMessages as text } from './messages';
import { Sparkline } from './sparkline';
import type { TileTarget } from './tile-target';

export interface KpiLedgerProps {
  ledger?: Ledger;
  loading?: boolean;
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
      <span data-testid={`${figure.id}-count`} className="block text-xs text-fg-muted">
        {figure.noBase}
      </span>
    );
  }
  return (
    <span data-testid={`${figure.id}-count`} className="block text-xs text-fg-muted">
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

/**
 * Where the status letters sit in a column, the same for every column at each width: from 1280 px beside the figure
 * (value row), below that at the end of the count line, where the narrower columns (about 100 px on a tablet, still
 * tight at 1024 px) have no room beside "30.0%". One element moved by the grid, so the letters are in the page once.
 */
const LETTERS_PLACE = 'col-start-2 row-start-3 self-start justify-self-end xl:row-start-2 xl:self-center';
/** A row of the column that shares its line with the letters at these widths keeps to the first track. */
const VALUE_PLACE = { withLetters: 'col-start-1 col-end-3 row-start-2 xl:col-end-2', alone: 'col-start-1 col-end-3 row-start-2' };
const FOOT_PLACE = 'col-start-1 col-end-3 row-start-4';
const COUNT_PLACE = { withLetters: 'col-start-1 col-end-2 row-start-3 xl:col-end-3', alone: 'col-start-1 col-end-3 row-start-3' };

/** The figure's status letters, as text: a click on the figure opens its rows in the register. */
function Letters({ figure }: { figure: LedgerFigure }) {
  if (figure.codes.length === 0) return null;
  // A space between the chips: the visible text is "A B", not "AB".
  return (
    <span data-testid={`${figure.id}-letters`} className={cx('inline-flex shrink-0 items-center gap-1 p-1', LETTERS_PLACE)}>
      {figure.codes.map((c, i) => (
        <Fragment key={c.code}>
          {i > 0 && ' '}
          <StatusChip code={c.code} description={c.description} size="sm" />
        </Fragment>
      ))}
    </span>
  );
}

/** Brand scale only: the lead figure 40 / 600, the others 32 / 600; Progress (light) one step smaller. */
function figureSize(lead: boolean | undefined, light: boolean): string {
  if (light) return lead ? 'text-3xl' : 'text-2xl';
  return lead ? 'text-4xl' : 'text-3xl';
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

/** Phones: the lead on its own row, then 2 x 2; from 768 px five equal columns in one strip. */
const LEAD_SPAN = 'col-span-2 border-b border-(--kpi-rule) md:col-span-1 md:border-b-0';
/** -1 px start margin: the divider of a row's first column slips under the strip's clipped edge. */
const REST_SPAN = '-ms-px border-s border-(--kpi-rule) [&:nth-child(n+4)]:border-t md:[&:nth-child(n+4)]:border-t-0';
/** The band: a solid card with hairline dividers between the figures (glass.css `.glass-kpi`, no blur). */
const STRIP = 'glass-kpi grid grid-cols-2 overflow-hidden rounded-card md:grid-cols-5';

interface ColumnProps extends KpiLedgerProps {
  figure: LedgerFigure;
  lead?: boolean;
  foot?: ReactNode;
}

/** The value, a stretched button when the figure opens the register (its after-element covers the column). */
function Value({ figure, lead, onOpen, variant, frozen, settle }: ColumnProps) {
  const value = (
    <span className="inline-block">
      <span data-testid={`${figure.id}-value`} className={cx('block whitespace-nowrap font-semibold tracking-[-0.02em] tabular-nums', figureSize(lead, variant === 'light'))}>
        <Figure value={figure.rate} format="percent" animate="none" unitClassName="ms-0.5 text-base font-medium text-fg-muted" />
      </span>
      {frozen && <FrozenRule settle={settle} />}
    </span>
  );
  const target = figure.open;
  if (!onOpen || !target) return value;
  return (
    <button
      type="button"
      // An explicit name ("Approved 62.5%"), not aria-labelledby: it must not depend on how the digits are built.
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
    <div className="col-start-1 col-end-3 row-start-1 flex min-h-7 min-w-0 items-center gap-1.5">
      <span id={labelId} className="whitespace-nowrap text-sm font-medium text-fg-muted">
        {figure.label}
      </span>
      <CountHelp label={figure.label} help={figure.help} onOpen={onOpen} />
    </div>
  );
}

function Column(props: ColumnProps) {
  const { figure, lead, loading, onOpen, foot } = props;
  const labelId = useId();
  const clickable = Boolean(onOpen && figure.open);
  const place = figure.codes.length > 0 ? 'withLetters' : 'alone';
  return (
    <div
      data-testid={figure.id}
      className={cx(
        // Subgrid (4 rows: head, value, count, foot): a head that wraps lines up every value in the strip row.
        // Two tracks of its own: the content, and the status letters at the end of the value or the count row.
        'ui-ledger-col relative row-span-4 grid min-w-0 grid-cols-[minmax(0,1fr)_auto] grid-rows-subgrid gap-x-2 gap-y-1 p-4 transition-colors duration-(--motion-hover)',
        lead ? LEAD_SPAN : REST_SPAN,
        clickable && 'hover:bg-hover',
      )}
    >
      {/* The letters are not in the head row: in the narrow columns they wrapped onto a second head line, so every
          column's head had a different shape. */}
      <ColumnHead figure={figure} labelId={labelId} onOpen={clickable && figure.open ? () => onOpen?.(figure.open as TileTarget) : undefined} />
      {loading ? (
        <Skeleton className={cx('my-1', VALUE_PLACE.alone, lead ? 'h-10 w-32' : 'h-8 w-24')} />
      ) : (
        <div className={cx('min-w-0 self-center', VALUE_PLACE[place])}>
          <Value {...props} />
        </div>
      )}
      {loading ? (
        <span className={COUNT_PLACE.alone} />
      ) : (
        <div className={cx('min-w-0', COUNT_PLACE[place])}>
          <Secondary figure={figure} />
        </div>
      )}
      {!loading && <Letters figure={figure} />}
      {foot ? <div className={cx(FOOT_PLACE, 'self-end pt-3')}>{foot}</div> : <span aria-hidden="true" className={FOOT_PLACE} />}
    </div>
  );
}

/**
 * The KPI strip of the dashboards: five equal columns in one bordered strip, Approved first (40 px figure, sparkline
 * foot), then Under review, Revise / rejected, Overdue and Late vs plan (32 px). The figures come from the API as they
 * are; nothing is counted here. No motion: the digits do not roll.
 */
export function KpiLedger(props: KpiLedgerProps) {
  const { ledger, loading, variant = 'hero', frozen } = props;
  if (!ledger) return <LedgerSkeleton />;
  const light = variant === 'light';
  return (
    <section
      aria-label={frozen ? `${text.label}, ${text.frozen.toLowerCase()}` : text.label}
      aria-busy={loading || undefined}
      data-testid={light ? 'kpi-ledger' : 'kpi-hero'}
      data-frozen={frozen ? '' : undefined}
      className={STRIP}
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
    <section aria-label={text.label} aria-busy="true" data-testid="kpi-hero" className={STRIP}>
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className={cx('flex flex-col gap-2 p-4', i === 0 ? LEAD_SPAN : REST_SPAN)}>
          <Skeleton className="h-4 w-24" />
          <Skeleton className={i === 0 ? 'h-10 w-32' : 'h-8 w-24'} />
          <Skeleton className="h-3 w-28" />
        </div>
      ))}
    </section>
  );
}
