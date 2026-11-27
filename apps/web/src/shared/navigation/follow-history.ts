/**
 * Tests only: the in-memory `next/navigation` stand-ins follow `history.pushState` / `replaceState` the way the Next
 * router does (D55), so screens that write the URL with `replaceUrl` / `pushUrl` re-render with the new query string.
 * Patches the jsdom history once per stand-in; `onUrl` gets `pathname?query` of every pushed or replaced URL. The
 * returned `silentReplace` sets the jsdom URL without telling the stand-in (its reset between tests).
 */
export function followHistory(onUrl: (href: string) => void): { silentReplace: (href: string) => void } {
  const { history } = window;
  const replace = history.replaceState.bind(history);
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = history[method].bind(history);
    history[method] = (data: unknown, unused: string, url?: string | URL | null) => {
      original(data, unused, url);
      if (url !== undefined && url !== null) {
        const next = new URL(String(url), window.location.href);
        onUrl(`${next.pathname}${next.search}`);
      }
    };
  }
  return { silentReplace: (href) => replace(null, '', href) };
}
