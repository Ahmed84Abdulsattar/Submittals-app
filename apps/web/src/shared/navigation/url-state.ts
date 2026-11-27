/**
 * D55: the one way the report screens write their view state (project, log, filters, page, open row) into the URL.
 *
 * `router.replace` / `router.push` of Next is a server round trip: the root layout is dynamic (cookies), so every
 * change of the query string fetched a new RSC payload, and the screen (the controlled Project select included) kept
 * the old state until it arrived. The native History API is integrated into the Next router instead: `usePathname` and
 * `useSearchParams` follow at once, nothing is fetched, the page is not re-rendered on the server and the URL can still
 * be bookmarked, shared and reloaded. `null` state lets Next copy its own history state into the entry, so back /
 * forward keep working.
 */

/** Replaces the current history entry (a filter or project change). */
export function replaceUrl(href: string): void {
  window.history.replaceState(null, '', href);
}

/** Adds a history entry (another project's dashboard: back returns to the previous one). */
export function pushUrl(href: string): void {
  window.history.pushState(null, '', href);
}

/** `pathname?query`, or the bare pathname when the query is empty. */
export function hrefOf(pathname: string, params: URLSearchParams | string): string {
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
