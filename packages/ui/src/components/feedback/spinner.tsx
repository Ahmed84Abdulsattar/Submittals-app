import type { CSSProperties } from 'react';
import { cx } from '../../lib/cx';

export interface SpinnerProps {
  /** Pixel size (default 20). */
  size?: number;
  /** Accessible name. Pass "" to hide the spinner when a parent already announces loading. */
  label?: string;
  className?: string;
}

/**
 * Indeterminate progress ring. Inherits the text colour. It keeps turning under reduced motion (it is not a
 * ui-motion element): a still ring reads as a frozen screen, and a small steady rotation is not decorative motion.
 */
export function Spinner({ size = 20, label = 'Loading', className }: SpinnerProps) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      className={cx(
        'ui-spinner inline-block shrink-0 rounded-full border-2 border-current border-e-transparent',
        className,
      )}
      style={{ width: size, height: size, animation: 'ui-spin 0.8s linear infinite' }}
    />
  );
}

export interface SkeletonProps {
  className?: string;
  /** Milliseconds a load must last before the placeholder shows (default 200): quick loads never flash a skeleton. */
  delay?: number;
}

/**
 * Placeholder block for content that is loading, in the shape of the final layout (size it with Tailwind classes:
 * h-4 w-32). A soft band sweeps across it (1400 ms loop, transform only; static tint under reduced motion). It keeps
 * its space from the start but fades in only after the delay (200 ms by default). The delay is pure CSS
 * (animation-delay), so hundreds of skeleton cells cost no state, timers or re-renders.
 */
export function Skeleton({ className, delay = 200 }: SkeletonProps) {
  const style = { '--ui-skeleton-delay': delay + 'ms' } as CSSProperties;
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cx('ui-skeleton block rounded-sm', className)}
    />
  );
}
