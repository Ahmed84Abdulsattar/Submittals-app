/**
 * Hash routing: `#/register?project=i128&log=SD`. A page is `{ path, title, nav?, render(ctx) }`; `render` fills
 * `ctx.root` and may return a cleanup. `ctx.watch(fn)` subscribes to store changes until the page is left.
 */
import type { ChangeKind } from './store';
import { store } from './store';

export interface Route {
  /** First segment: 'dashboard', 'register'... */
  readonly path: string;
  /** Further segments: `#/dashboard/i128` -> ['i128']. */
  readonly params: readonly string[];
  readonly query: URLSearchParams;
}

export interface PageContext {
  readonly root: HTMLElement;
  readonly route: Route;
  /** Runs `fn` on every store change while this page is shown. */
  watch(fn: (kind: ChangeKind) => void): void;
  /** Changes the query of the current route without re-rendering the page (keeps state shareable). */
  setQuery(patch: Record<string, string | null>): void;
}

export interface PageDef {
  readonly path: string;
  readonly title: string;
  render(ctx: PageContext): void | (() => void);
}

export function parseHash(hash = window.location.hash): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [pathPart = '', queryPart = ''] = raw.split('?');
  const segments = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
  return { path: segments[0] ?? 'dashboard', params: segments.slice(1), query: new URLSearchParams(queryPart) };
}

export function hrefOf(path: string, query?: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== null && v !== undefined && v !== '') q.set(k, v);
  const qs = q.toString();
  return `#/${path}${qs ? `?${qs}` : ''}`;
}

export function navigate(path: string, query?: Record<string, string | null | undefined>): void {
  window.location.hash = hrefOf(path, query);
}

/** Starts the router: renders the page of the current hash into `outlet` and again on every hash change. */
export function startRouter(
  pages: readonly PageDef[],
  outlet: HTMLElement,
  onRoute: (route: Route, page: PageDef) => void,
): void {
  let cleanups: (() => void)[] = [];
  const show = () => {
    for (const fn of cleanups) fn();
    cleanups = [];
    const route = parseHash();
    const page = pages.find((p) => p.path === route.path) ?? pages[0];
    if (page === undefined) return;
    outlet.replaceChildren();
    const ctx: PageContext = {
      root: outlet,
      route,
      watch: (fn) => cleanups.push(store.on(fn)),
      setQuery: (patch) => {
        const q = new URLSearchParams(parseHash().query);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null || v === '') q.delete(k);
          else q.set(k, v);
        }
        const next = `#/${[route.path, ...route.params].map(encodeURIComponent).join('/')}${q.toString() ? `?${q}` : ''}`;
        if (next === window.location.hash) return;
        try {
          history.replaceState(null, '', next);
        } catch {
          // Some browsers refuse history changes on file://: the page still works, the address just stays.
        }
      },
    };
    onRoute(route, page);
    const cleanup = page.render(ctx);
    if (typeof cleanup === 'function') cleanups.push(cleanup);
    document.title = `${page.title} · Innovo Submittals demo`;
  };
  window.addEventListener('hashchange', show);
  show();
}
