import { cx } from '../../lib/cx';
import { useExclusiveSlot } from '../../lib/use-exclusive';

const CIRCLES = 10;

export interface ConcentricCirclesProps {
  /** Pixel width and height (default 160). */
  size?: number;
  className?: string;
}

/**
 * Innovo signature graphic: 10 keyline circles (1px, scales with the viewBox). Draws in the current
 * text colour: slate on white, white on slate (aqua on slate via className="text-primary").
 * Decorative, hidden from assistive tech, and only one instance renders at a time (brand p.40-44).
 * Never place it behind data tables or charts.
 */
export function ConcentricCircles({ size = 160, className }: ConcentricCirclesProps) {
  const visible = useExclusiveSlot();
  if (!visible)
    return (
      <span style={{ width: size, height: size }} className={cx('inline-block', className)} aria-hidden="true" />
    );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth={0.5}
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {Array.from({ length: CIRCLES }, (_, i) => (
        <circle key={i} cx={50} cy={50} r={((i + 1) * 49) / CIRCLES} />
      ))}
    </svg>
  );
}
