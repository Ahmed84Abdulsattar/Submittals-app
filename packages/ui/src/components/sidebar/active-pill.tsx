import { useEffect, useState, type RefObject } from 'react';
import { cx } from '../../lib/cx';

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const FALLBACK_HEIGHT = 44;

function measure(nav: HTMLElement): Box | null {
  const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
  if (!current) return null;
  return {
    top: current.offsetTop,
    left: current.offsetLeft,
    width: current.offsetWidth,
    height: current.offsetHeight || FALLBACK_HEIGHT,
  };
}

/** Scrolls only the list itself, and only when the current item is not fully visible. */
function keepInView(nav: HTMLElement | null) {
  const box = nav && measure(nav);
  if (!nav || !box) return;
  const end = box.top + box.height;
  if (box.top < nav.scrollTop) nav.scrollTop = box.top;
  else if (end > nav.scrollTop + nav.clientHeight) nav.scrollTop = end - nav.clientHeight + 8;
}

const same = (a: Box | null, b: Box | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.top === b.top &&
    a.left === b.left &&
    a.width === b.width &&
    a.height === b.height);

/**
 * The one active pill of the side panel (Option A glossy aqua: gradient, glow and top highlight, see .ui-nav-pill). It is a single element that slides to the current
 * item with `translateY` (320 ms spring); item colours cross-fade. It re-measures after every render and when the
 * navigation resizes (collapse, fonts), and does not animate on the first placement.
 */
export function ActivePill({ navRef }: { navRef: RefObject<HTMLElement | null> }) {
  const [box, setBox] = useState<Box | null>(null);
  const [ready, setReady] = useState(false);
  const top = box?.top;
  // A list longer than the window opens scrolled to the current page.
  useEffect(() => {
    if (top !== undefined) keepInView(navRef.current);
  }, [navRef, top]);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return undefined;
    const update = () => setBox((prev) => (same(prev, measure(nav)) ? prev : measure(nav)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    const frame = requestAnimationFrame(() => setReady(true));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });
  if (!box) return null;
  return (
    <span
      aria-hidden="true"
      data-testid="active-pill"
      style={{
        insetInlineStart: box.left,
        inlineSize: box.width,
        blockSize: box.height,
        transform: `translateY(${box.top}px)`,
      }}
      className={cx(
        'ui-nav-pill pointer-events-none absolute top-0 -z-10 rounded-xl',
        ready && 'ui-motion transition-transform duration-320 ease-spring',
      )}
    />
  );
}
