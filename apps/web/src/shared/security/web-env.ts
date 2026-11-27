/**
 * The web server's own settings (D58, agreed with devops). Pure and dependency-free: used by next.config.ts (build),
 * src/proxy.ts, the /api forwarder and src/instrumentation.ts (runtime).
 *
 * Build time:  NEXT_PUBLIC_API_MODE (mock | live); a production build must be live unless ALLOW_DEMO_BUILD=1 (e2e and
 *              demo builds on the mock API); INNOVO_RELEASE_BUILD=true (the release image) is live only, flag or not.
 * Run time:    API_PROXY_TARGET (where /api/* is forwarded, e.g. the API container's internal URL),
 *              WEB_ENFORCE_HTTPS=true (HSTS + upgrade-insecure-requests; off for http://localhost runs).
 */
export type WebEnv = Readonly<Record<string, string | undefined>>;

/** Development default of API_PROXY_TARGET (the NestJS dev server). */
export const DEFAULT_API_PROXY_TARGET = 'http://localhost:4000';

export class WebConfigError extends Error {
  constructor(
    readonly variable: string,
    message: string,
  ) {
    super(`${variable}: ${message}`);
    this.name = 'WebConfigError';
  }
}

const isTrue = (value: string | undefined): boolean => ['true', '1'].includes(value?.trim().toLowerCase() ?? '');

export const isReleaseBuild = (env: WebEnv): boolean => isTrue(env.INNOVO_RELEASE_BUILD);
export const isLiveMode = (env: WebEnv): boolean => env.NEXT_PUBLIC_API_MODE === 'live';
export const isHttpsEnforced = (env: WebEnv): boolean => isTrue(env.WEB_ENFORCE_HTTPS);
export const isDemoBuildAllowed = (env: WebEnv): boolean => isTrue(env.ALLOW_DEMO_BUILD);

/**
 * Checks of `next build` (security review W2 and S1): a production build is live, so the demo data
 * service, the demo accounts and the dev helpers are never shipped by accident. A build on the mock API needs the
 * explicit ALLOW_DEMO_BUILD=1 (e2e, stakeholder demos); the release image (INNOVO_RELEASE_BUILD=true) never allows it.
 */
export function assertBuildConfig(env: WebEnv): void {
  if (!isLiveMode(env)) {
    const got = `got NEXT_PUBLIC_API_MODE="${env.NEXT_PUBLIC_API_MODE ?? ''}"`;
    if (isReleaseBuild(env)) {
      throw new WebConfigError('NEXT_PUBLIC_API_MODE', `a release build (INNOVO_RELEASE_BUILD=true) must be live, ${got}.`);
    }
    if (env.NODE_ENV === 'production' && !isDemoBuildAllowed(env)) {
      throw new WebConfigError(
        'NEXT_PUBLIC_API_MODE',
        `a production build must be live, ${got}. For an e2e or demo build on the mock API set ALLOW_DEMO_BUILD=1.`,
      );
    }
  }
  const base = env.NEXT_PUBLIC_API_BASE_URL;
  if (base && !base.startsWith('/') && !isHttpUrl(base)) {
    throw new WebConfigError('NEXT_PUBLIC_API_BASE_URL', 'must be a path ("/api") or an http(s) URL.');
  }
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Where the web server forwards /api/*: an http(s) origin with an optional path prefix, no query or credentials.
 * Unset: the dev default, except in production where the image must be told (no silent localhost in a container).
 */
export function apiProxyTarget(env: WebEnv): URL {
  const raw = env.API_PROXY_TARGET?.trim();
  if (!raw) {
    if (env.NODE_ENV === 'production') throw new WebConfigError('API_PROXY_TARGET', 'is required in production.');
    return new URL(DEFAULT_API_PROXY_TARGET);
  }
  if (!isHttpUrl(raw)) throw new WebConfigError('API_PROXY_TARGET', 'must be an http(s) URL.');
  const url = new URL(raw);
  if (url.username || url.password || url.search || url.hash) {
    throw new WebConfigError('API_PROXY_TARGET', 'must not carry credentials, a query or a fragment.');
  }
  return url;
}

/** Origins the CSP must allow for API calls: only an absolute NEXT_PUBLIC_API_BASE_URL adds one. */
export function apiConnectOrigins(env: WebEnv): string[] {
  const base = env.NEXT_PUBLIC_API_BASE_URL;
  return base && isHttpUrl(base) ? [new URL(base).origin] : [];
}
