import { useSyncExternalStore } from 'react';
import { followHistory } from '@/shared/navigation/follow-history';

/**
 * In-memory stand-in for next/navigation: the URL query string lives here, `router.replace` updates it
 * and re-renders subscribers, so tests can check the URL state the register keeps.
 */
let search = '';
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setUrl(url: string): void {
  search = url.includes('?') ? (url.split('?')[1] ?? '') : '';
  emit();
}

/** The register writes the URL with the History API (D55), which the Next router follows: so does this stand-in. */
const jsdom = followHistory(setUrl);

export const currentSearch = (): URLSearchParams => new URLSearchParams(search);

export function resetUrl(initial = ''): void {
  jsdom.silentReplace(initial ? `/submittals?${initial}` : '/submittals');
  search = initial;
  emit();
}

export const navigationMock = {
  usePathname: () => '/submittals',
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => search, () => search)),
  useRouter: () => ({ replace: setUrl, push: setUrl }),
};
