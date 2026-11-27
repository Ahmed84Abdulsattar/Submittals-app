'use client';

import { canViewTransition, runViewTransition, type SharedElements } from '@innovo/ui';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';

/** Longest wait for the new route to commit; after it the transition finishes with whatever is on screen. */
export const COMMIT_TIMEOUT_MS = 2_000;

export interface NavigateOptions {
  /** Shared elements of the current page, named before the old snapshot (at most 4, v4 §14.4.3). */
  from?: SharedElements;
  /** Shared elements of the new page, looked up once it has committed. */
  to?: () => SharedElements;
}

type Navigate = (href: string, options?: NavigateOptions) => Promise<void>;

const NavigateContext = createContext<Navigate | null>(null);

const pathOf = (href: string): string => new URL(href, window.location.href).pathname;

/** The pathname has changed (the new route has committed), or the time-out has passed. */
function useCommitSignal() {
  const pathname = usePathname();
  const waiters = useRef<(() => void)[]>([]);
  useLayoutEffect(() => {
    const ready = waiters.current;
    waiters.current = [];
    ready.forEach((resolve) => resolve());
  }, [pathname]);
  return useCallback(
    () =>
      new Promise<void>((resolve) => {
        waiters.current.push(resolve);
        window.setTimeout(resolve, COMMIT_TIMEOUT_MS);
      }),
    [],
  );
}

/** Files and API routes (attachments, exports, downloads) are never page navigations. */
const isFileUrl = (url: URL): boolean => url.pathname.startsWith('/api/') || /\.[a-z0-9]{2,5}$/i.test(url.pathname);

/**
 * A plain left click on an in-app link to another page. Left alone: modified or non-primary clicks, a target other
 * than _self, `download`, other origins, the same page (hash or query only), events already handled, files.
 */
export function internalTarget(event: MouseEvent): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const anchor = (event.target as Element | null)?.closest?.('a[href]');
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return null;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname === window.location.pathname || isFileUrl(url)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Route transitions (v4 §14.4.3): every client navigation to another page runs inside a View Transition. `main` is
 * the root named `page` (`ui-vt-page`): the old page fades out in 120 ms, the new one runs its entrance. In-app link
 * clicks are taken over in the capture phase (Next's Link sees `defaultPrevented` and stands down); code navigates with
 * `useNavigate()`. No API, reduced motion or a low-performance device: links and `router.push` work as they always did.
 */
export function RouteTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const committed = useCommitSignal();
  const navigate = useCallback<Navigate>(
    async (href, options = {}) => {
      const samePage = typeof window !== 'undefined' && pathOf(href) === window.location.pathname;
      if (samePage || !canViewTransition()) {
        router.push(href);
        return;
      }
      await runViewTransition(async () => {
        const done = committed();
        router.push(href);
        await done;
      }, options);
    },
    [router, committed],
  );
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!canViewTransition()) return;
      const href = internalTarget(event);
      if (href === null) return;
      event.preventDefault();
      void navigate(href);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [navigate]);
  return <NavigateContext.Provider value={navigate}>{children}</NavigateContext.Provider>;
}

/** Navigate with a route transition (and shared elements). Outside the provider it falls back to `router.push`. */
export function useNavigate(): Navigate {
  const router = useRouter();
  const navigate = useContext(NavigateContext);
  return useMemo<Navigate>(() => navigate ?? (async (href) => router.push(href)), [navigate, router]);
}
