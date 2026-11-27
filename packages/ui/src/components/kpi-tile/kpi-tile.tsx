import { useId, useRef, type ReactNode } from 'react';
import type { IconName } from '../../icons/icon';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { formatCountOf, formatRate } from '../../lib/format';
import { useCountUp } from '../../lib/use-count-up';
import { useGlare } from '../../lib/use-glare';
import type { StatusTone } from '../../tokens';
import { toneStyles } from '../badge/status';
import { Skeleton } from '../feedback/spinner';
import {
  Caption,
  CodeChips,
  KpiValue,
  Meter,
  SplitBar,
  type KpiCode,
  type KpiMeterColor,
  type KpiSplitPart,
} from './kpi-tile-parts';

export type { KpiCode, KpiMeterColor, KpiSplitPart } from './kpi-tile-parts';

interface KpiTileBase {
  /** What is measured, e.g. "Approved". One line; the full text is the tooltip. */
  label: string;
  /** Context line, e.g. "Target 10 %" or "Excel saved 19 Oct 2026, 09:00". */
  caption?: string;
  /** Small icon before the caption (a clock on Overdue). */
  captionIcon?: IconName;
  /** The letters this tile counts, as chips next to the label (Approved: A B). */
  codes?: readonly KpiCode[];
  /**
   * Status category: adds the matching icon next to the label when there are no letter chips. Colour is
   * never the only signal. (The v1 side stripe is gone.)
   */
  tone?: StatusTone;
  /**
   * Hero = glass plate for the dark hero panel (top highlight, static sheen, pointer-following glare).
   * default = plain card tile for summary strips on light pages.
   */
  variant?: 'default' | 'hero';
  loading?: boolean;
  /** Set as `data-testid` on the element holding the number (e2e hooks). */
  valueTestId?: string;
  /** Makes the whole tile a button (e.g. jump to the register filtered by this status). */
  onClick?: () => void;
  /** Makes the whole tile a link (renders an anchor), e.g. to the register filtered by this status. */
  href?: string;
  className?: string;
}

/** Plain-count variant: Total stays a number. */
export interface KpiCountTileProps extends KpiTileBase {
  /** Already computed and formatted by the API / packages/domain. The UI never recomputes KPIs. */
  value: ReactNode;
  /**
   * Animates the shown number from its previous value (from 0 on first paint) to `to` and ends on exactly
   * `format(to)`. `to` is the API value (no maths here); `format` is the same formatter you would use for
   * `value`. Reduced motion shows the final text at once. When set, it replaces `value`.
   */
  countUp?: { to: number; format: (n: number) => string };
  /** Two-part bar under the figure (Total: Shop Drawings / Material). Counts from the API. */
  split?: readonly KpiSplitPart[];
  rate?: undefined;
  meter?: undefined;
}

/** Summary variant (docs/05 section 10.9): percentage first and large, count as secondary text. */
export interface KpiSummaryTileProps extends KpiTileBase {
  /** Unrounded fraction from the API (0.625 shows "62.5 %"); null when the base is zero shows "–". */
  rate: number | null;
  /** Numerator, shown as "25 of 40" together with `base`. */
  count?: number;
  /** Denominator that the rate is based on. */
  base?: number;
  /** Draws the rate as a 4 px meter on the bottom edge: a status letter's colour, or aqua for Overdue and Late vs plan. */
  meter?: KpiMeterColor;
  value?: undefined;
  countUp?: undefined;
  split?: undefined;
}

export type KpiTileProps = KpiCountTileProps | KpiSummaryTileProps;

export interface KpiShown {
  value: ReactNode;
  secondary?: string;
}

/** What to print: the count-up value, or the rate counting up from its previous value. */
export function useKpiShown(props: KpiTileProps): KpiShown {
  const rate = props.rate;
  const live = !props.loading;
  const counted = useCountUp(props.countUp?.to ?? 0, props.countUp !== undefined && live);
  const percent = useCountUp((rate ?? 0) * 100, rate !== undefined && rate !== null && live);
  if (rate !== undefined) {
    const hasCount = props.count !== undefined && props.base !== undefined;
    const exact = rate !== null && percent === rate * 100;
    return {
      value: formatRate(rate === null || exact ? rate : percent / 100),
      secondary: hasCount ? formatCountOf(props.count ?? 0, props.base ?? 0) : undefined,
    };
  }
  return { value: props.countUp ? props.countUp.format(counted) : props.value };
}

function Heading({ props }: { props: KpiTileProps }) {
  const style = props.tone ? toneStyles[props.tone] : undefined;
  return (
    <span
      className={cx(
        'flex min-h-10 items-start gap-2 text-sm font-medium leading-5',
        (props.onClick || props.href) && 'pe-6',
      )}
    >
      <span className="flex min-w-0 items-start gap-2">
        {style && !props.codes && <Icon name={style.icon} size={20} className="shrink-0" />}
        <span title={props.label} className="line-clamp-2">
          {props.label}
        </span>
      </span>
    </span>
  );
}

function Body(props: KpiTileProps) {
  const { caption, captionIcon, loading, valueTestId, variant } = props;
  const { value, secondary } = useKpiShown(props);
  const hero = variant === 'hero';
  const muted = hero ? 'text-hero-muted' : 'text-fg-muted';
  return (
    <>
      <span className={cx('block', muted)}>
        <Heading props={props} />
      </span>
      <span className="flex flex-wrap items-end justify-between gap-x-2 gap-y-1">
        {loading ? (
          <Skeleton className="mt-2 h-10 w-24" />
        ) : (
          <KpiValue value={value} testId={valueTestId} />
        )}
        {props.codes && <CodeChips codes={props.codes} hero={hero} />}
      </span>
      {secondary && !loading && (
        <span className={cx('mt-1 block text-caption tabular-nums', muted)}>{secondary}</span>
      )}
      {props.split && !loading && <SplitBar parts={props.split} hero={hero} />}
      {caption && <Caption text={caption} icon={captionIcon} className={muted} />}
      {props.meter && props.rate !== undefined && props.rate !== null && !loading && (
        <Meter fraction={props.rate} color={props.meter} hero={hero} />
      )}
    </>
  );
}

const frames = {
  default: 'glass-card rounded-card p-4 text-start text-fg sm:p-5',
  hero: 'ui-hero-tile ui-on-dark rounded-tile p-4 pb-5 text-start text-hero-fg',
} as const;

/** The top-end corner arrow that marks a clickable tile. */
function TileArrow() {
  return (
    <Icon
      name="arrow-up-right"
      size={16}
      className="pointer-events-none absolute end-3 top-3 opacity-60"
    />
  );
}

/** Class names of the tile frame: layout, material, and the clickable affordances. */
function frameClass(props: KpiTileProps, clickable: boolean) {
  const variant = props.variant ?? 'default';
  return cx(
    // h-full: tiles in a row stretch to the tallest one, so a tile without a caption is not shorter.
    'relative flex h-full min-w-0 flex-col overflow-hidden',
    frames[variant],
    clickable && 'ui-focus w-full cursor-pointer active:scale-98 active:duration-100',
    clickable && variant === 'default' && 'ui-lift',
    props.className,
  );
}

/**
 * Inside a clickable tile the chips are static (a button must not contain another interactive element), so their
 * meaning is given to assistive tech as the tile's accessible description instead.
 */
function TileContent({
  props,
  clickable,
  descId,
}: {
  props: KpiTileProps;
  clickable: boolean;
  descId: string;
}) {
  const described = props.codes?.filter((c) => c.description);
  return (
    <>
      <Body {...props} />
      {clickable && <TileArrow />}
      {clickable && described && described.length > 0 && (
        <span id={descId} className="sr-only">
          Counts {described.map((c) => c.code + ': ' + c.description).join(', ')}
        </span>
      )}
    </>
  );
}

/** Headline tile for the dashboards: a count (Total) or a percentage with its count underneath. Clickable (onClick or href) tiles show an arrow-up-right in the top-end corner, lift 2 px on hover and press to 0.98. */
export function KpiTile(props: KpiTileProps) {
  const { onClick, href } = props;
  const ref = useRef<HTMLElement | null>(null);
  const descId = useId();
  useGlare(ref);
  const clickable = Boolean(onClick || href);
  const setRef = (el: HTMLElement | null) => {
    ref.current = el;
  };
  const common = {
    ref: setRef,
    'aria-busy': props.loading || undefined,
    'aria-describedby': clickable && props.codes?.some((c) => c.description) ? descId : undefined,
    className: frameClass(props, clickable),
  };
  const body = <TileContent props={props} clickable={clickable} descId={descId} />;
  if (href) {
    return (
      <a {...common} href={href} data-interactive="true">
        {body}
      </a>
    );
  }
  if (onClick) {
    return (
      <button {...common} type="button" onClick={onClick} data-interactive="true">
        {body}
      </button>
    );
  }
  return <div {...common}>{body}</div>;
}
