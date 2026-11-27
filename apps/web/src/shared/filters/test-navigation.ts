import { useSyncExternalStore } from 'react';
import { followHistory } from '../navigation/follow-history';

/**
 * In-memory stand-in for next/navigation used by the report screens' tests: the query string lives here,
 * `router.replace` / `push` update it and re-render subscribers, so a test can check the URL state.
 * Use it as `vi.mock('next/navigation', () => navigationMock('/'))`.
 */
let search = '';
let lastPath = '';
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setUrl(url: string): void {
  const [path = '', query = ''] = url.split('?');
  lastPath = path;
  search = query;
  emit();
}

/** Screens write the URL with the History API (D55), which the Next router follows: so does this stand-in. */
const jsdom = followHistory(setUrl);

export const currentSearch = (): URLSearchParams => new URLSearchParams(search);
/** The path of the last `push` / `replace` (empty before any). */
export const currentPath = (): string => lastPath;

export function resetUrl(initial = ''): void {
  jsdom.silentReplace(initial ? `${window.location.pathname}?${initial}` : window.location.pathname);
  search = initial;
  lastPath = '';
  emit();
}

export function navigationMock(pathname: string) {
  return {
    usePathname: () => pathname,
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => search, () => search)),
    useRouter: () => ({ replace: setUrl, push: setUrl }),
  };
}
