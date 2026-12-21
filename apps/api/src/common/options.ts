/** Settings the shared HTTP layer needs. The config module maps the environment variables onto this. */
export interface CommonOptions {
  readonly nodeEnv: 'development' | 'test' | 'production';
  /** `Secure` flag of the session and CSRF cookies. Must be true behind HTTPS (production). */
  readonly cookieSecure: boolean;
  /** Sliding session lifetime: a session unused this long ends. */
  readonly sessionIdleMinutes: number;
  /** Absolute session lifetime from sign-in, however active (security review M1); unset = 12. */
  readonly sessionAbsoluteHours?: number;
  /** Server secret that binds the CSRF token to the session (at least 32 characters). */
  readonly csrfSecret: string;
  /** Browser origins allowed to call write routes. Empty: the `Origin` must match the request's own `Host`. */
  readonly allowedOrigins: readonly string[];
  /** Serves /api/docs (Swagger UI) and /api/docs/openapi.json. */
  readonly docsEnabled: boolean;
  /**
   * Production behind HTTPS: the cookies are named `__Host-innovo_session` / `__Host-innovo_csrf` (Secure, Path=/, no
   * Domain: the browser refuses them from a sub-domain or over http). Off: `innovo_session` / `innovo_csrf`.
   */
  readonly hostPrefixedCookies?: boolean;
  /**
   * Express `trust proxy` (TRUST_PROXY): which proxies' X-Forwarded-For / -Proto are believed, so `request.ip` is the
   * client (rate limit, login attempts, audit). Unset / false: the socket peer.
   */
  readonly trustProxy?: false | number | readonly string[];
  /** Sign-in attempts (login, change-password) per client address per 15 minutes; unset = 100. */
  readonly loginRateLimitPerIp?: number;
  /** D68: heavy portfolio requests one process runs at once (PORTFOLIO_MAX_CONCURRENT); unset = 2. */
  readonly portfolioMaxConcurrent?: number;
  /** D68: heavy portfolio requests that may wait for a slot (PORTFOLIO_MAX_QUEUED); more are refused at once. Unset = 4. */
  readonly portfolioMaxQueued?: number;
  /** D68: how long a queued heavy request waits for a slot before 503 (PORTFOLIO_QUEUE_WAIT_MS). Unset = 5000. */
  readonly portfolioQueueWaitMs?: number;
  /** D68: concurrent Excel exports one process prepares (PORTFOLIO_EXPORT_MAX_CONCURRENT, name kept). Unset = 1. */
  readonly portfolioExportMaxConcurrent?: number;
  /** pino level. */
  readonly logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
}

export const COMMON_OPTIONS = Symbol('COMMON_OPTIONS');
