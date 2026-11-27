import { useId, type CSSProperties, type ReactNode } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { Skeleton } from '../feedback/spinner';
import { StatusChip } from '../status-chip/status-chip';
import { useKpiShown, type KpiTileProps } from './kpi-tile';
import { meterFill, type KpiSplitPart } from './kpi-tile-parts';

/** A column is a KpiTile's props plus an optional `testId` (data-testid on the column element, the button or link itself). */
export type KpiHeroColumn = KpiTileProps & { testId?: string };

export interface KpiHeroProps {
  /** One entry per column. Same data as a KpiTile (the UI never recomputes a KPI); `variant` and `className` are ignored. */
  columns: readonly KpiHeroColumn[];
  /** The single caption under the strip, e.g. "Excel saved 19 Oct 2026, 09:00". */
  caption?: ReactNode;
  loading?: boolean;
  /** Accessible name of the strip (default "Summary"). */
  label?: string;
  className?: string;
}

const splitText = (parts: readonly KpiSplitPart[]) =>
  parts.map((p) => `${p.label} ${p.value.toLocaleString('en-GB')}`).join(' · ');

/** "56.3%" (v4 format, no space) splits into the figure and a small, quiet percent sign (weight 500, muted). */
function Figure({ value, testId }: { value: ReactNode; testId?: string }) {
  const text = typeof value === 'string' ? value : undefined;
  const percent = text?.match(/^(.*\d)%$/);
  return (
    <span
      data-testid={testId}
      className="block whitespace-nowrap text-kpi font-semibold tabular-nums tracking-[-0.025em]"
    >
      {percent ? (
        <>
          {percent[1]}
          <span className="ms-[0.1em] text-xl font-medium text-hero-muted">%</span>
        </>
      ) : (
        value
      )}
    </span>
  );
}

function Inset({ fraction, color }: { fraction: number; color: NonNullable<KpiTileProps['meter']> }) {
  const width = `${Math.min(1, Math.max(0, fraction)) * 100}%`;
  return (
    <span aria-hidden="true" className="ui-kpi-meter">
      <span
        className="block h-full rounded-full transition-[inline-size] duration-(--motion-slow) ease-out"
        style={{ inlineSize: width, background: meterFill(color, false) }}
      />
    </span>
  );
}

function ColumnBody({ props, loading }: { props: KpiTileProps; loading?: boolean }) {
  const { value, secondary } = useKpiShown({ ...props, loading });
  const line = secondary ?? (props.split ? splitText(props.split) : props.caption);
  const clickable = Boolean(props.onClick || props.href);
  return (
    <>
      <span className="flex min-h-10 items-start justify-between gap-2">
        <span title={props.label} className="ui-kpi-label min-w-0 flex-1 text-caption font-medium text-hero-muted">
          {props.label}
        </span>
        {props.codes && (
          <span className="flex shrink-0 items-center gap-1">
            {props.codes.map((c) => (
              <StatusChip key={c.code} code={c.code} description={c.description} size="sm" />
            ))}
          </span>
        )}
      </span>
      {loading ? (
        <Skeleton className="my-1 h-10 w-24" />
      ) : (
        <Figure value={value} testId={props.valueTestId} />
      )}
      <span className="block truncate text-caption tabular-nums text-hero-muted">
        {loading ? ' ' : (line ?? ' ')}
      </span>
      {props.meter && props.rate !== undefined && props.rate !== null && !loading && (
        <Inset fraction={props.rate} color={props.meter} />
      )}
      {clickable && (
        <Icon
          name="arrow-up-right"
          size={16}
          className="ui-kpi-arrow pointer-events-none absolute end-4 top-4"
        />
      )}
    </>
  );
}

function Column({ props, loading }: { props: KpiHeroColumn; loading?: boolean }) {
  const descId = useId();
  const common = {
    className: cx('ui-kpi-col ui-focus', (props.onClick || props.href) && 'cursor-pointer'),
    'data-testid': props.testId,
    'aria-busy': loading || undefined,
    'aria-describedby': props.codes?.some((c) => c.description) ? descId : undefined,
  };
  const body = <ColumnBody props={props} loading={loading} />;
  const described = props.codes?.filter((c) => c.description) ?? [];
  const hint =
    (props.onClick || props.href) && described.length > 0 ? (
      <span id={descId} className="sr-only">
        Counts {described.map((c) => `${c.code}: ${c.description}`).join(', ')}
      </span>
    ) : null;
  if (props.href)
    return (
      <a {...common} href={props.href}>
        {body}
        {hint}
      </a>
    );
  if (props.onClick)
    return (
      <button {...common} type="button" onClick={props.onClick}>
        {body}
        {hint}
      </button>
    );
  return <div {...common}>{body}</div>;
}

/**
 * The flat KPI band (v3 12.5): one slate glass slab with N columns separated by hairline dividers and no inner boxes.
 * Every column is a label (13) with its letter chips inline at the end, a 48 px figure and ONE secondary line. Clickable
 * columns tint on hover and show an arrow. 3 px progress bars sit inset 16 px at the foot. At most 148 px tall on a
 * desktop row; it wraps to 3 then 2 columns on narrower screens. Put the page title in a PageHeader above it.
 */
export function KpiHero({ columns, caption, loading, label = 'Summary', className }: KpiHeroProps) {
  const style = { '--kpi-cols': columns.length } as CSSProperties;
  return (
    <section aria-label={label} className={cx('min-w-0', className)}>
      <div className="ui-kpi-hero glass-kpi" style={style}>
        {columns.map((c, i) => (
          <Column key={`${c.label}-${i}`} props={c} loading={loading || c.loading} />
        ))}
      </div>
      {caption && <p className="mt-2 px-1 text-caption text-fg-muted">{caption}</p>}
    </section>
  );
}
