import { PROBLEM_STATUS, PROBLEM_TITLES, type ProblemDetails } from '@innovo/contracts';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';

/** Window of the sign-in rate limit; the account lockout (ADR-0013) still applies inside it. */
export const LOGIN_RATE_WINDOW_MS = 15 * 60_000;
export const DEFAULT_LOGIN_RATE_LIMIT = 100;
/** Bounded memory: past this many addresses the expired windows are swept, then the oldest dropped. */
const MAX_TRACKED_KEYS = 10_000;

/** Routes that check a password: each call counts against the caller's address. Compared in lower case, whatever the path's case. */
const LIMITED_ROUTES: readonly string[] = ['/api/auth/login', '/api/auth/change-password'];

interface Window {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window counter per key (the client address). In memory, per process: with several API replicas each one counts
 * on its own; the per-account lockout in the database is the shared limit. Returns the seconds to wait when refused.
 */
export class FixedWindowLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(key: string): number | null {
    const now = this.now();
    let window = this.windows.get(key);
    if (window === undefined || window.resetAt <= now) {
      this.makeRoom(now);
      window = { count: 0, resetAt: now + this.windowMs };
      this.windows.set(key, window);
    }
    window.count += 1;
    return window.count > this.limit ? Math.ceil((window.resetAt - now) / 1000) : null;
  }

  get size(): number {
    return this.windows.size;
  }

  private makeRoom(now: number): void {
    if (this.windows.size < MAX_TRACKED_KEYS) return;
    for (const [key, window] of this.windows) if (window.resetAt <= now) this.windows.delete(key);
    const oldest = this.windows.keys().next();
    if (this.windows.size >= MAX_TRACKED_KEYS && oldest.done !== true) this.windows.delete(oldest.value);
  }
}

function tooManyRequests(retryAfterSeconds: number): ProblemDetails {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return {
    type: 'about:blank',
    title: PROBLEM_TITLES.TOO_MANY_REQUESTS,
    status: PROBLEM_STATUS.TOO_MANY_REQUESTS,
    code: 'TOO_MANY_REQUESTS',
    detail: `Too many sign-in attempts from this address. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
  };
}

/**
 * Express middleware: limits POST /api/auth/login and /api/auth/change-password per client address (`request.ip`,
 * which honours TRUST_PROXY behind Azure ingress). Over the limit: 429 problem+json with Retry-After.
 */
export function loginRateLimit(limit: number, logger: Logger, limiter = new FixedWindowLimiter(limit, LOGIN_RATE_WINDOW_MS)) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (request.method !== 'POST' || !LIMITED_ROUTES.includes(request.path.toLowerCase().replace(/\/+$/, ''))) {
      next();
      return;
    }
    const retryAfter = limiter.take(request.ip ?? 'unknown');
    if (retryAfter === null) {
      next();
      return;
    }
    logger.warn({ requestId: request.id, path: request.path }, 'sign-in rate limit reached');
    const body = tooManyRequests(retryAfter);
    response.status(body.status).setHeader('retry-after', String(retryAfter));
    response.type('application/problem+json').send(JSON.stringify(body));
  };
}
