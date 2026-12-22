import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { COMMON_OPTIONS, type CommonOptions } from '../options';

export const SESSION_COOKIE = 'innovo_session';
export const CSRF_COOKIE = 'innovo_csrf';
export const CSRF_HEADER = 'x-csrf-token';
/** Cookie-name prefix the browser accepts only with Secure, Path=/ and no Domain (production, RFC 6265bis). */
const HOST_PREFIX = '__Host-';

export interface CookieNames {
  readonly session: string;
  readonly csrf: string;
}

/** The cookie names in use: `__Host-` prefixed in production behind HTTPS, plain otherwise. */
export function cookieNames(options: { readonly hostPrefixedCookies?: boolean; readonly cookieSecure: boolean }): CookieNames {
  const prefix = options.hostPrefixedCookies === true && options.cookieSecure ? HOST_PREFIX : '';
  return { session: `${prefix}${SESSION_COOKIE}`, csrf: `${prefix}${CSRF_COOKIE}` };
}

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

/** Reads one cookie from the `Cookie` header (no cookie-parser needed). */
export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.cookie;
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Issues and clears the session cookie (httpOnly, Secure, SameSite=Strict) and its CSRF companion. Used by the auth
 * module's login, logout and change-password use cases; the guard uses `csrfTokenFor` to verify writes and re-issues
 * both cookies when it slides the session.
 */
@Injectable()
export class SessionCookies {
  readonly names: CookieNames;

  constructor(@Inject(COMMON_OPTIONS) private readonly options: CommonOptions) {
    this.names = cookieNames({ hostPrefixedCookies: options.env === 'production', cookieSecure: options.auth.cookieSecure });
  }

  /** A new random session token and the hash the database stores. */
  newToken(): { token: string; tokenHash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, tokenHash: sha256(token) };
  }

  /** The CSRF token of a session: an HMAC of the session's token hash, so an attacker without the session cannot forge it. */
  csrfTokenFor(tokenHash: string): string {
    return createHmac('sha256', this.options.auth.sessionSecret).update(tokenHash).digest('base64url');
  }

  /** Sets both cookies; `lifetimeMs` defaults to the idle time (sign-in) and is the session's remaining time on a refresh. */
  issue(response: Response, token: string, lifetimeMs: number = this.options.auth.sessionIdleMinutes * 60_000): void {
    const maxAge = Math.max(0, lifetimeMs);
    const base = {
      secure: this.options.auth.cookieSecure,
      sameSite: 'strict' as const,
      path: '/',
      maxAge,
    };
    response.cookie(this.names.session, token, { ...base, httpOnly: true });
    // Readable by the web app, which echoes it in `x-csrf-token` on writes.
    response.cookie(this.names.csrf, this.csrfTokenFor(sha256(token)), { ...base, httpOnly: false });
  }

  clear(response: Response): void {
    const base = { secure: this.options.auth.cookieSecure, sameSite: 'strict' as const, path: '/' };
    response.clearCookie(this.names.session, { ...base, httpOnly: true });
    response.clearCookie(this.names.csrf, { ...base, httpOnly: false });
  }
}
