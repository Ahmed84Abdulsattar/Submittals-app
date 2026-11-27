'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/** A page toolbar may hold this slot at its start; the compact title then sits in it instead of in its own bar. */
export const COMPACT_SLOT_SELECTOR = '[data-compact-slot]';
/** Sticky page toolbars (FilterBar, the report filter bar). Without a slot they keep the top edge to themselves. */
const STICKY_TOOLBAR_SELECTOR = '.glass-sticky, [data-sticky-toolbar]';

interface PageTitleState {
  title: string | null;
  /** The page title has scrolled out above the viewport. */
  compact: boolean;
  /** Where the compact title goes: a toolbar slot, the shell's own bar (`bar`) or nowhere (`none`). */
  target: Element | 'bar' | 'none';
}

const initial: PageTitleState = { title: null, compact: false, target: 'bar' };

function targetIn(main: HTMLElement): PageTitleState['target'] {
  const slot = main.querySelector(COMPACT_SLOT_SELECTOR);
  if (slot !== null) return slot;
  return main.querySelector(STICKY_TOOLBAR_SELECTOR) === null ? 'bar' : 'none';
}

/**
 * Watches the page's one h1 (v4 §14.4.8): the h1 is the sentinel after the page header. Pages render their h1 after
 * their data arrives, so the main region is observed for the h1 appearing or being replaced. IntersectionObserver
 * only; the large title itself is never scaled (crispness rule §12.8).
 */
function usePageTitle(): PageTitleState {
  const pathname = usePathname();
  const [state, setState] = useState<PageTitleState>(initial);
  useEffect(() => {
    const main = document.getElementById('main');
    if (main === null || typeof IntersectionObserver === 'undefined') return;
    let watched: Element | null = null;
    const io = new IntersectionObserver(([entry]) => {
      if (entry === undefined) return;
      const compact = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      setState((s) => (s.compact === compact ? s : { ...s, compact }));
    });
    const scan = () => {
      const h1 = main.querySelector('h1');
      const title = h1?.textContent?.trim() || null;
      const target = targetIn(main);
      setState((s) => (s.title === title && s.target === target ? s : { ...s, title, target }));
      if (h1 === watched) return;
      if (watched !== null) io.unobserve(watched);
      watched = h1;
      setState((s) => ({ ...s, compact: false }));
      if (h1 !== null) io.observe(h1);
    };
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(main, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      io.disconnect();
      setState(initial);
    };
  }, [pathname]);
  return state;
}

function CompactTitle({ title, shown }: { title: string; shown: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-shown={shown}
      data-testid="compact-title"
      className="compact-title block min-w-0 truncate text-base font-semibold text-fg"
    >
      {title}
    </span>
  );
}

/**
 * Compact sticky header: when the page title leaves the viewport, a 16 / 600 copy of it fades in (opacity +
 * translateY 4 → 0, 200 ms) at the start of the page's sticky toolbar, or, on pages without one, in a slim glass bar of
 * the shell. Visual only (`aria-hidden`): the h1 stays the accessible title. Takes no layout space, so nothing jumps.
 */
export function CompactHeader() {
  const { title, compact, target } = usePageTitle();
  if (title === null || target === 'none') return null;
  if (target !== 'bar') return createPortal(<CompactTitle title={title} shown={compact} />, target);
  return (
    <div className="sticky top-14 z-20 h-0 lg:top-0">
      <div
        data-shown={compact}
        data-testid="compact-bar"
        className="compact-bar pointer-events-none absolute inset-x-0 top-0 mx-auto flex h-12 w-full max-w-[1440px] items-center px-4 sm:px-6"
      >
        <CompactTitle title={title} shown={compact} />
      </div>
    </div>
  );
}
