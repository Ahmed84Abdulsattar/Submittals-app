import type { AppConfig } from '../platform/config';

type Http = AppConfig['http'];
type Auth = AppConfig['auth'];

/**
 * Settings the shared HTTP layer needs: the matching parts of the validated configuration, taken as they are (the
 * composition root passes its `AppConfig`). The parts a test may leave out are optional and have the defaults named here.
 */
export interface CommonOptions {
  /** `production` also names the cookies `__Host-...` (with Secure cookies) and keeps personal data out of the logs. */
  readonly env: AppConfig['env'];
  /** pino level. */
  readonly logLevel: AppConfig['logLevel'];
  /**
   * `allowedOrigins`: browser origins allowed to call write routes; empty = the `Origin` must match the request's `Host`.
   * `docsEnabled`: serves /api/docs (Swagger UI) and /api/docs/openapi.json.
   * `trustProxy` (TRUST_PROXY): which proxies' X-Forwarded-For / -Proto are believed, so `request.ip` is the client
   * (rate limit, login attempts, audit). Unset / false: the socket peer.
   */
  readonly http: Pick<Http, 'allowedOrigins' | 'docsEnabled'> & Partial<Pick<Http, 'trustProxy'>>;
  /**
   * `sessionSecret`: also binds the CSRF token to the session (at least 32 characters).
   * `cookieSecure`: the `Secure` flag of the session and CSRF cookies; must be true behind HTTPS (production).
   * `sessionIdleMinutes`: a session unused this long ends. `sessionAbsoluteHours`: the hard end from sign-in, however
   * active; unset = 12. `loginRateLimitPerIp`: sign-in attempts per client address per 15 minutes; unset = 100.
   */
  readonly auth: Pick<Auth, 'sessionSecret' | 'sessionIdleMinutes' | 'cookieSecure'> &
    Partial<Pick<Auth, 'sessionAbsoluteHours' | 'loginRateLimitPerIp'>>;
  /**
   * D68: the per-process caps of the heavy portfolio routes (unset: 2 running, 4 waiting, 5000 ms wait) and of the Excel
   * exports (`exportMaxConcurrent`, unset = 1).
   */
  readonly portfolio?: Partial<AppConfig['portfolio']>;
}

export const COMMON_OPTIONS = Symbol('COMMON_OPTIONS');
