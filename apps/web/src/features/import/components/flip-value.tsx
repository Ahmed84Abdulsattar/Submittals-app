import type { CSSProperties, ReactNode } from 'react';

interface FlipValueProps {
  /** Null = not known yet: the placeholder shows. */
  value: ReactNode | null;
  placeholder: string;
  /** Position in a sequence: each flips 80 ms after the previous one. */
  index?: number;
}

/**
 * A value that flips in (v4 §14.3): the placeholder moves up and out while the value comes up from below, 220 ms,
 * inside one clipped line so nothing around it moves. Both layers share one grid cell; only the one shown is read.
 * Reduced motion: an opacity change only.
 */
export function FlipValue({ value, placeholder, index = 0 }: FlipValueProps) {
  const shown = value !== null;
  const delay = { '--flip-delay': `${index * 80}ms` } as CSSProperties;
  return (
    <span data-shown={shown} style={delay} className="flip-value inline-grid min-w-0 overflow-clip align-bottom">
      <span aria-hidden={shown} className="flip-value-placeholder text-fg-muted">
        {placeholder}
      </span>
      <span aria-hidden={!shown} className="flip-value-value min-w-0">
        {value}
      </span>
    </span>
  );
}
