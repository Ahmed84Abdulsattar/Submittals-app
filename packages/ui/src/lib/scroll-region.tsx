import { useCallback, useState, type ReactNode } from 'react';
import { cx } from './cx';
import { EdgeCues } from './edge-cues';
import { useFitViewport } from './use-fit-viewport';
import { useSidewaysMore } from './use-sideways-more';

export interface ScrollRegionProps {
  /** Accessible name, e.g. "Submittal register (scrollable)". */
  label: string;
  className?: string;
  /**
   * Cap the height so the region ends inside the browser window, keeping this many pixels free below
   * it. Leave unset for a region sized by `className` only.
   */
  fitReserve?: number;
  children: ReactNode;
}

/**
 * Scrollable area that keyboard users can focus and scroll with the arrow keys (WCAG 2.1.1,
 * axe rule scrollable-region-focusable). tabIndex is passed through a spread on purpose: the
 * jsx-a11y rule against tabindex on non-interactive elements targets decorative focus stops, not
 * scrollers, and this is the single place in the package that needs it. An edge that cuts content off sideways gets a soft
 * strip (`data-more-x` and `EdgeCues`), so a wide table never looks complete when it is not.
 */
export function ScrollRegion({ label, className, fitReserve, children }: ScrollRegionProps) {
  const focusable = { tabIndex: 0 };
  const { setElement, maxHeight } = useFitViewport<HTMLDivElement>(fitReserve !== undefined, {
    reserve: fitReserve ?? 0,
  });
  const [scrolled, setScrolled] = useState(false);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const moreX = useSidewaysMore(box);
  const attach = useCallback(
    (el: HTMLDivElement | null) => {
      setElement(el);
      setBox(el);
    },
    [setElement],
  );
  return (
    <EdgeCues>
    <div
      data-scrolled={scrolled}
      data-more-x={moreX}
      onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
      ref={attach}
      style={maxHeight === undefined ? undefined : { maxHeight }}
      role="region"
      aria-label={label}
      {...focusable}
      className={cx(
        'group/scroll ui-focus overflow-auto focus-visible:-outline-offset-2',
        className,
      )}
    >
      {children}
    </div>
    </EdgeCues>
  );
}
