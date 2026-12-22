'use client';

import { canViewTransition, runViewTransition, type SharedElements } from '@innovo/ui';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

/**
 * Longest wait for the new route to commit inside the View Transition. The browser shows a still frame of the old page
 * while it waits, so the wait is short: a slower page finishes the transition and shows the progress bar instead.
 */
export const COMMIT_TIMEOUT_MS = 300;
/** The progress bar gives up on a navigation that never commits (a refused or cancelled one), so it never stays forever. */
export const PENDING_LIMIT_MS = 15_000;

export interface NavigateOptions {
  /** Shared elements of the current page, named before the old snapshot (at most 4, v4 §14.4.3). */
  from?: SharedElements;
  /** Shared elements of the new page, looked up once it has committed. */
  to?: () => SharedElements;
}

type Navigate = (href: string, options?: NavigateOptions) => Promise<void>;

const NavigateContext = createContext<Navigate | null>(null);
/** The page a navigation is on its way to (path, query, hash), or null. */
const PendingContext = createContext<string | null>(null);

export const pathOf = (href: string): string => new URL(href, window.location.href).pathname;

/** The pathname has changed (the new route has committed), or the time-out has passed. */
function useCommitSignal(onCommit: () => void) {
  const pathname = usePathname();
  const waiters = useRef<(() => void)[]>([]);
  useLayoutEffect(() => {
    const ready = waiters.current;
    waiters.current = [];
    ready.forEach((resolve) => resolve());
    onCommit();
  }, [pathname, onCommit]);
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

/** In-app link clicks: the progress bar starts at once; with View Transitions the click is taken over by `navigate`. */
function useLinkClicks(navigate: Navigate, start: (href: string) => void) {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const href = internalTarget(event);
      if (href === null) return;
      // The bar shows from the click, also when Next's own link navigates (no View Transitions).
      start(href);
      if (!canViewTransition()) return;
      event.preventDefault();
      void navigate(href);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [navigate, start]);
}

/**
 * Route transitions (v4 §14.4.3): every client navigation to another page runs inside a View Transition. `main` is
 * the root named `page` (`ui-vt-page`): the old page fades out in 120 ms, the new one runs its entrance. In-app link
 * clicks are taken over in the capture phase (Next's Link sees `defaultPrevented` and stands down); code navigates with
 * `useNavigate()`. No API, reduced motion or a low-performance device: links and `router.push` work as they always did.
 * `progressOffset`: the margin classes that keep the progress bar clear of the side panel (the content column's own).
 */
export function RouteTransitionProvider({ children, progressOffset }: { children: ReactNode; progressOffset?: string }) {
  const router = useRouter();
  const { pending, start, done } = usePendingNavigation();
  const committed = useCommitSignal(done);
  const navigate = useCallback<Navigate>(
    async (href, options = {}) => {
      const samePage = typeof window !== 'undefined' && pathOf(href) === window.location.pathname;
      if (!samePage) start(href);
      if (samePage || !canViewTransition()) {
        router.push(href);
        return;
      }
      await runViewTransition(async () => {
        const arrived = committed();
        router.push(href);
        await arrived;
      }, options);
    },
    [router, committed, start],
  );
  useLinkClicks(navigate, start);
  return (
    <NavigateContext.Provider value={navigate}>
      <PendingContext.Provider value={pending}>
        {pending !== null && <RouteProgress offset={progressOffset ?? ''} />}
        {children}
      </PendingContext.Provider>
    </NavigateContext.Provider>
  );
}

/**
 * True from the click on a link (or a `navigate` call) to another page until that page has committed: the shell marks
 * `main` busy with it.
 */
export function useRoutePending(): boolean {
  return useContext(PendingContext) !== null;
}

/** The page a navigation is on its way to (to light the link that was clicked), or null. */
export function usePendingTarget(): string | null {
  return useContext(PendingContext);
}

/** The target of a navigation under way: set at once, cleared by the commit (or the time limit). */
function usePendingNavigation() {
  const [pending, setPending] = useState<string | null>(null);
  const limit = useRef<number | undefined>(undefined);
  const done = useCallback(() => {
    window.clearTimeout(limit.current);
    setPending(null);
  }, []);
  const start = useCallback((href: string) => {
    window.clearTimeout(limit.current);
    limit.current = window.setTimeout(() => setPending(null), PENDING_LIMIT_MS);
    setPending(href);
  }, []);
  useEffect(() => () => window.clearTimeout(limit.current), []);
  return { pending, start, done };
}

const LOADING_PAGE = 'Loading the page';

/**
 * Thin bar along the top while the next page is on its way; it fades in after 100 ms, so a fast page never flashes it.
 * Aqua over the slate top bar of phones and tablets, slate over the light page from 1024 px. There the bar starts
 * where the side panel ends (`offset`): drawn over the slate panel, the slate bar could not be seen in the light theme.
 */
function RouteProgress({ offset }: { offset: string }) {
  return (
    <div
      role="progressbar"
      aria-label={LOADING_PAGE}
      className={`route-progress pointer-events-none fixed inset-x-0 top-0 z-[200] h-0.5 overflow-hidden ${offset}`}
    >
      <span className="route-progress-bar block h-full w-1/3 rounded-full bg-aqua lg:bg-primary" />
    </div>
  );
}

/** Navigate with a route transition (and shared elements). Outside the provider it falls back to `router.push`. */
export function useNavigate(): Navigate {
  const router = useRouter();
  const navigate = useContext(NavigateContext);
  return useMemo<Navigate>(() => navigate ?? (async (href) => router.push(href)), [navigate, router]);
}
