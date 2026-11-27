import { InvalidConfigError } from './errors';

export const API_MODES = ['mock', 'live'] as const;
export type ApiMode = (typeof API_MODES)[number];

function isApiMode(value: string): value is ApiMode {
  return (API_MODES as readonly string[]).includes(value);
}

/** Parses NEXT_PUBLIC_API_MODE. Unset or empty means `mock` (the frontend-first default, ADR-0003). */
export function parseApiMode(raw: string | undefined): ApiMode {
  if (raw === undefined || raw === '') return 'mock';
  if (isApiMode(raw)) return raw;
  throw new InvalidConfigError('NEXT_PUBLIC_API_MODE', raw);
}

// Next.js inlines NEXT_PUBLIC_* at build time only when referenced literally like this.
export const apiMode: ApiMode = parseApiMode(process.env.NEXT_PUBLIC_API_MODE);

/** True when the app runs on the browser mock API: gate demo-only UI (reset demo data) on this. */
export const isMockMode = (): boolean => apiMode === 'mock';

/**
 * The demo helpers (`/api/dev/*`, the demo logins) exist only on the mock API and not in a production build.
 * A function, so the environment is read when called.
 */
export const devToolsEnabled = (): boolean =>
  process.env.NODE_ENV !== 'production' && apiMode === 'mock';
