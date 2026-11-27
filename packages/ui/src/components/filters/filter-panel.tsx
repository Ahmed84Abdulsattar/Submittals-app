import { useEffect, useState, type ReactNode } from 'react';
import { canAnimate } from '../../lib/motion';
import { cx } from '../../lib/cx';
import { Button } from '../button/button';

/** Close transition length in ms (keep in step with .ui-filter-panel in tokens-motion.css). */
const CLOSE_MS = 280;

export interface FilterPanelProps {
  id: string;
  open: boolean;
  children: ReactNode;
  /** Footer actions, shown only when `showFooter` is true (changes pending). */
  onClearAll?: () => void;
  onApply?: () => void;
  showFooter?: boolean;
  clearAllLabel?: string;
  applyLabel?: string;
  className?: string;
}

/** True while the panel is open and for the length of the close animation, so it is never hidden mid-motion. */
function useRendered(open: boolean): boolean {
  const [rendered, setRendered] = useState(open);
  // Opening marks it rendered during render (no effect, no extra frame); closing clears it after the animation.
  if (open && !rendered) setRendered(true);
  useEffect(() => {
    if (open) return undefined;
    const timer = setTimeout(() => setRendered(false), CLOSE_MS);
    return () => clearTimeout(timer);
  }, [open]);
  return open || (rendered && canAnimate());
}

/**
 * The inline Filters panel (v3 section 12.4): it pushes the content, opening and closing on grid-template-rows
 * 0fr to 1fr (420 ms open, 260 ms close, damped spring easing) while the inside fades and rises 8 px. Closed, it is
 * `inert` and `visibility: hidden`, so it has no stray tab stops and nothing is announced. Reduced motion is instant.
 */
export function FilterPanel(props: FilterPanelProps) {
  const { id, open, children, showFooter, className } = props;
  const visible = useRendered(open);
  return (
    <div
      id={id}
      data-open={open ? 'true' : 'false'}
      inert={!visible}
      aria-hidden={visible ? undefined : true}
      style={{ visibility: visible ? 'visible' : 'hidden' }}
      className="ui-filter-panel"
    >
      <div className="ui-filter-panel__inner">
        <div className={cx('glass-card mt-3 rounded-card p-5', className)}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
          {showFooter && (
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-row pt-4">
              <Button variant="ghost" size="sm" onClick={props.onClearAll}>
                {props.clearAllLabel ?? 'Clear all'}
              </Button>
              <Button size="sm" onClick={props.onApply}>
                {props.applyLabel ?? 'Apply'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
