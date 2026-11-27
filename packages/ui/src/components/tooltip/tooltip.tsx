import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

export interface TooltipProps {
  /** Text or small markup shown in the tooltip (e.g. a status description). */
  content: ReactNode;
  /** Where it opens relative to the trigger: above (default) or at the inline end (side navigation). */
  placement?: 'top' | 'end';
  /** Delay in ms before it opens on hover or focus (default 150). 0 opens at once. */
  delay?: number;
  /** Classes for the wrapper around the trigger; replaces the default `inline-flex` (e.g. `block` for a full-width nav item). */
  className?: string;
  /** Turn the tooltip off without unmounting the trigger (e.g. the nav label is already visible). */
  disabled?: boolean;
  children: ReactNode;
}

interface Anchor {
  x: number;
  y: number;
}

function anchorOf(el: HTMLElement, placement: 'top' | 'end'): Anchor {
  const r = el.getBoundingClientRect();
  return placement === 'top'
    ? { x: r.left + r.width / 2, y: r.top - 8 }
    : { x: r.right + 8, y: r.top + r.height / 2 };
}

const transforms = { top: 'translate(-50%, -100%)', end: 'translateY(-50%)' } as const;

/** Opens after the delay on hover or focus, closes on leave, blur and Esc. */
function useTooltipState(placement: 'top' | 'end', delay: number) {
  const wrapper = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [anchor, setAnchor] = useState<Anchor | null>(null);

  const show = useCallback(() => {
    window.clearTimeout(timer.current);
    const open = () => wrapper.current && setAnchor(anchorOf(wrapper.current, placement));
    if (delay <= 0) open();
    else timer.current = window.setTimeout(open, delay);
  }, [delay, placement]);

  /** Opens at once (a tap on a touch screen). */
  const showNow = useCallback(() => {
    window.clearTimeout(timer.current);
    if (wrapper.current) setAnchor(anchorOf(wrapper.current, placement));
  }, [placement]);

  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setAnchor(null);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!anchor) return undefined;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    // A tap anywhere outside the trigger closes it (phones have no mouse-leave).
    const onOutside = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) hide();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [anchor, hide]);

  return { wrapper, anchor, show, showNow, hide };
}

interface BubbleProps {
  id: string;
  anchor: Anchor;
  placement: 'top' | 'end';
  children: ReactNode;
}

function Bubble({ id, anchor, placement, children }: BubbleProps) {
  const style: CSSProperties = {
    insetInlineStart: anchor.x,
    insetBlockStart: anchor.y,
    transform: transforms[placement],
    animation: 'ui-fade-in var(--motion-instant) var(--ease-out)',
  };
  return createPortal(
    <span
      id={id}
      role="tooltip"
      style={style}
      className="ui-motion pointer-events-none fixed z-[60] max-w-64 glass-tooltip rounded-lg px-2.5 py-1.5 text-xs font-medium text-fg"
    >
      {children}
    </span>,
    document.body,
  );
}

/** Hover and keyboard-focus tooltip. Esc closes it. Rendered in a portal, so overflow and clip-path never cut it. */
export function Tooltip(props: TooltipProps) {
  const { content, placement = 'top', delay = 150, className, disabled, children } = props;
  const id = useId();
  const { wrapper, anchor, show, showNow, hide } = useTooltipState(placement, delay);
  const open = anchor !== null && !disabled;
  const child =
    open && isValidElement(children)
      ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
          'aria-describedby': id,
        })
      : children;
  return (
    <span
      ref={wrapper}
      className={className ?? 'inline-flex'}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onPointerUp={(e) => e.pointerType === 'touch' && showNow()}
    >
      {child}
      {open && (
        <Bubble id={id} anchor={anchor} placement={placement}>
          {content}
        </Bubble>
      )}
    </span>
  );
}
