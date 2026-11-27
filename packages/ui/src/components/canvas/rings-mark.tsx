import { cx } from '../../lib/cx';

export interface RingsMarkProps {
  /** Pixel width and height (default 160). */
  size?: number;
  /** Number of concentric circles (default 9, the logo motif). */
  rings?: number;
  /** Pulse outward once every 1.6 s (opacity only): the loading state instead of a spinner. Off under reduced motion. */
  pulse?: boolean;
  className?: string;
}

/**
 * The brand's concentric-circle motif as a watermark, empty-state graphic or loading mark. 1 px strokes that do not
 * scale (`vector-effect`), drawn in the current text colour. Unlike ConcentricCircles it has no "one per page" limit,
 * because it is a quiet texture, not the page's graphic. Decorative: hidden from assistive tech.
 */
export function RingsMark({ size = 160, rings = 9, pulse, className }: RingsMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      aria-hidden="true"
      focusable="false"
      className={cx('ui-icon', className)}
    >
      {Array.from({ length: rings }, (_, i) => (
        <circle
          key={i}
          cx={50}
          cy={50}
          r={((i + 1) * 49) / rings}
          className={pulse ? 'ui-ring-pulse' : undefined}
          style={pulse ? { animationDelay: `${i * 120}ms` } : undefined}
        />
      ))}
    </svg>
  );
}
