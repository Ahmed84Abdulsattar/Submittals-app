'use client';

import { useEffect, useRef } from 'react';

/** Where the open submittal sits in the rows of the current page, and its neighbours. */
export interface DrawerNav {
  previousId: string | null;
  nextId: string | null;
  /** 1-based position on the page; 0 when the open submittal is not on it (e.g. an older revision). */
  at: number;
  total: number;
}

export function drawerNav(ids: readonly string[], openId: string | null): DrawerNav {
  const index = openId === null ? -1 : ids.indexOf(openId);
  if (index < 0) return { previousId: null, nextId: null, at: 0, total: ids.length };
  return { previousId: ids[index - 1] ?? null, nextId: ids[index + 1] ?? null, at: index + 1, total: ids.length };
}

/** Keys that belong to the focused control: typing, tabs, radios, options and menus keep their own arrows. */
const OWN_KEYS = 'input, textarea, select, [contenteditable="true"], [role="tab"], [role="radio"], [role="option"], [role="menuitem"], [role="slider"]';

const KEYS: Readonly<Record<string, 'previous' | 'next'>> = { '[': 'previous', ']': 'next', ArrowUp: 'previous', ArrowDown: 'next' };

/**
 * `[` / `↑` previous and `]` / `↓` next submittal while the drawer is open (v2-direction 14.5; Esc closes through the
 * drawer itself). Only keys pressed inside this drawer count, not in a dialog opened over it; a control that uses the
 * key itself (a field, the tabs) keeps it.
 */
export function useDrawerKeys(open: boolean, nav: DrawerNav, onOpen: (id: string) => void) {
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      const direction = KEYS[e.key];
      const target = e.target as HTMLElement | null;
      if (!direction || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !target) return;
      const dialog = anchor.current?.closest('[role="dialog"]');
      if (!dialog || target.closest('[role="dialog"]') !== dialog || target.closest(OWN_KEYS)) return;
      const id = direction === 'previous' ? nav.previousId : nav.nextId;
      if (id === null) return;
      e.preventDefault();
      onOpen(id);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, nav.previousId, nav.nextId, onOpen]);
  return anchor;
}
