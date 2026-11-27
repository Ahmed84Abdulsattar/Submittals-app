import type { CSSProperties } from 'react';
import { Icon } from '../../icons/icon';
import { cx } from '../../lib/cx';
import { statusColorOf } from '../../status-map';
import { toneStyles, type StatusDescriptor } from './status';

export interface BadgeProps {
  status: StatusDescriptor;
  /**
   * full: icon + code + label (default). label: icon + label. code: icon + code only (dense tables;
   * the label stays available as the accessible name and tooltip).
   */
  display?: 'full' | 'label' | 'code';
  className?: string;
}

/**
 * A known status letter takes its colours from the status map (tint, edge ring, theme text), so a badge,
 * a chip and a chart segment of the same code always match. Other codes fall back to their tone.
 */
function codeStyle(code: string): CSSProperties | undefined {
  const colour = statusColorOf(code);
  if (!colour) return undefined;
  // Solid: the mark mixed into the card colour (never translucent, so letters stay crisp).
  return {
    background: `color-mix(in srgb, ${colour.mark} var(--tint-mix), var(--bg-card))`,
    borderColor: colour.edge,
  };
}

/** Status pill: icon + text on a tinted background, so colour is never the only signal. */
export function Badge({ status, display = 'full', className }: BadgeProps) {
  const style = toneStyles[status.tone];
  const byCode = codeStyle(status.code);
  const codeOnly = display === 'code';
  return (
    <span
      title={codeOnly ? status.label : undefined}
      aria-label={codeOnly ? `${status.label} (${status.code})` : undefined}
      style={byCode}
      className={cx(
        'inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium text-fg',
        byCode ? (status.tone === 'notSubmitted' ? 'border-dashed' : '') : style.surface,
        className,
      )}
    >
      <Icon name={style.icon} size={16} />
      {display !== 'label' && <span className="font-semibold">{status.code}</span>}
      {display !== 'code' && <span className="truncate">{status.label}</span>}
    </span>
  );
}
