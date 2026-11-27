import type { CSSProperties, ReactNode } from 'react';
import { Icon, type IconName } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { formatCount } from '../../lib/format';
import { statusColor } from '../../status-map';
import { statusColorDark } from '../../status-map';
import type { StatusCode } from '../../tokens';
import { StatusChip } from '../status-chip/status-chip';

export interface KpiCode {
  /** Letter the tile counts ("A", "UR"). */
  code: string;
  /** Meaning of the letter (tooltip, accessible name). Project data. */
  description?: string;
}

/** A part of the Total tile's two-part bar, e.g. Shop Drawings and Material. Counts come from the API. */
export interface KpiSplitPart {
  label: string;
  value: number;
}

/** Colour of the tile's meter: a status letter, or aqua for the non-status rates (Overdue, Late vs plan). */
export type KpiMeterColor = StatusCode | 'aqua';

/** On the hero (slate in both themes) the dark palette is used as literal values; elsewhere the theme variables. */
export const meterFill = (color: KpiMeterColor, hero: boolean) => {
  if (color === 'aqua') return hero ? 'var(--color-aqua)' : 'var(--meter-aqua)';
  return hero ? (statusColorDark(color)?.mark ?? 'var(--color-aqua)') : statusColor[color].mark;
};

/** Thin rate meter on the bottom edge of a tile. `fraction` is the API rate (0 to 1). */
export function Meter(p: { fraction: number; color: KpiMeterColor; hero: boolean }) {
  const { fraction, color, hero } = p;
  const width = `${Math.min(1, Math.max(0, fraction)) * 100}%`;
  return (
    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-current/12">
      <span
        className="block h-full rounded-e-full transition-[inline-size] duration-(--motion-slow) ease-out"
        style={{ inlineSize: width, background: meterFill(color, hero) }}
      />
    </span>
  );
}

/** Two-part bar plus its legend ("SD 1,200 / MS 495"). Proportions are geometry only. */
export function SplitBar({ parts, hero }: { parts: readonly KpiSplitPart[]; hero: boolean }) {
  const fills = hero
    ? ['var(--hero-fg)', 'var(--color-sky)']
    : ['var(--series-primary)', 'var(--series-secondary)'];
  return (
    <span className="mt-2 block">
      <span aria-hidden="true" className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
        {parts.map((p, i) => (
          <span
            key={p.label}
            style={{ flexGrow: p.value, flexBasis: 0, background: fills[i % fills.length] }}
          />
        ))}
      </span>
      <span className="mt-1 flex flex-wrap gap-x-3 text-xs tabular-nums">
        {parts.map((p) => (
          <span key={p.label}>
            {p.label} {formatCount(p.value)}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Letter chips next to the label. */
export function CodeChips({ codes, hero }: { codes: readonly KpiCode[]; hero?: boolean }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1 pb-1">
      {codes.map((c) => (
        <StatusChip key={c.code} code={c.code} description={c.description} onDark={hero} />
      ))}
    </span>
  );
}

const sizeStyle: CSSProperties = { letterSpacing: '-0.02em' };

/** The KPI figure: 44 px (28 px under 400 px), tight tracking, and the percent sign small and quiet. */
export function KpiValue({ value, testId }: { value: ReactNode; testId?: string }) {
  const text = typeof value === 'string' ? value : undefined;
  // The formatRate shape "62.5%" (v4, no space) is split so the sign is small and quiet; text content is unchanged.
  const percent = text?.match(/^(.*\d)%$/);
  return (
    <span
      data-testid={testId}
      style={sizeStyle}
      className="mt-2 block whitespace-nowrap text-kpi-sm font-semibold leading-none min-[400px]:text-kpi"
    >
      {percent ? (
        <>
          {percent[1]}
          <span className="ms-[0.1em] text-[0.6em] font-medium opacity-70">%</span>
        </>
      ) : (
        value
      )}
    </span>
  );
}

export function Caption({
  text,
  icon,
  className,
}: {
  text: string;
  icon?: IconName;
  className?: string;
}) {
  return (
    <span className={cx('mt-1 flex items-center gap-1.5 text-xs', className)}>
      {icon && <Icon name={icon} size={16} />}
      {text}
    </span>
  );
}
