'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { NAV_COOKIE, type NavPreference } from './preferences';

const ONE_YEAR = 60 * 60 * 24 * 365;
const WIDE = '(min-width: 1280px)';

function writeCookie(value: NavPreference): void {
  document.cookie = `${NAV_COOKIE}=${value}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
}

/** True from 1280 px up, where the saved preference applies. The server assumes wide. */
function useIsWide(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

/**
 * Navigation state. From 1280 px the rail follows the saved preference (cookie `innovo.nav`, read on the
 * server so nothing jumps). On 768-1279 px the rail starts collapsed and expanding it is transient (it
 * overlays the content, never saved). The phone drawer is never persisted.
 */
export function useNavState(initial: NavPreference) {
  const wide = useIsWide();
  const [preferCollapsed, setPreferCollapsed] = useState(initial === 'collapsed');
  const [tabletCollapsed, setTabletCollapsed] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const setCollapsed = useCallback(
    (next: boolean) => {
      if (wide) {
        writeCookie(next ? 'collapsed' : 'expanded');
        setPreferCollapsed(next);
      } else {
        setTabletCollapsed(next);
      }
    },
    [wide],
  );

  // `overlay`: only the transient tablet rail closes on navigation and Esc; the pinned wide panel changes by its toggle.
  return { collapsed: wide ? preferCollapsed : tabletCollapsed, overlay: !wide, setCollapsed, drawerOpen, setDrawerOpen };
}
