import type { Request } from 'express';
import { forbidden } from '../problem/problem.exception';
import type { CommonOptions } from '../options';
import { CSRF_COOKIE, CSRF_HEADER, readCookie, safeEqual } from './session-cookie';

const SAFE_METHODS: readonly string[] = ['GET', 'HEAD', 'OPTIONS'];

export const isWrite = (request: Request): boolean => !SAFE_METHODS.includes(request.method);

/** Routes a user with a temporary password may still call (ADR-0013); the mock uses the same list. */
const PASSWORD_CHANGE_ROUTES: readonly string[] = [
  'GET /api/me',
  'POST /api/auth/change-password',
  'POST /api/auth/logout',
];

const routeOf = (request: Request): string => {
  const path = request.path.length > 1 ? request.path.replace(/\/+$/, '') : request.path;
  return `${request.method} ${path}`;
};

export function isPasswordChangeRoute(request: Request): boolean {
  return PASSWORD_CHANGE_ROUTES.includes(routeOf(request));
}

/**
 * Defence in depth for writes: a browser `Origin`, when sent, must be an allowed origin (or, with no list configured,
 * the API's own host). Requests without `Origin` (curl, server to server) pass; they cannot ride a victim's cookie.
 */
export function assertOriginAllowed(request: Request, options: CommonOptions): void {
  const origin = request.header('origin');
  if (origin === undefined || !isWrite(request)) return;
  const allowed =
    options.allowedOrigins.length > 0
      ? options.allowedOrigins.includes(origin)
      : hostOf(origin) === request.header('host');
  if (!allowed) throw forbidden('Request origin is not allowed.', 'ORIGIN_NOT_ALLOWED');
}

function hostOf(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

/**
 * Logout needs no CSRF token: a session whose token no longer matches (SESSION_SECRET changed) must still be able to
 * end, or the user is stuck signed in with every write refused. Forcing a logout is harmless, the session cookie is
 * SameSite=Strict and the Origin check still runs.
 */
const CSRF_EXEMPT_ROUTES: readonly string[] = ['POST /api/auth/logout'];

/** Double submit: the `x-csrf-token` header must equal the CSRF cookie and the token derived from the session. */
export function assertCsrf(request: Request, expected: string, cookieName: string = CSRF_COOKIE): void {
  if (!isWrite(request) || CSRF_EXEMPT_ROUTES.includes(routeOf(request))) return;
  const header = request.header(CSRF_HEADER);
  const cookie = readCookie(request, cookieName);
  const valid =
    header !== undefined &&
    cookie !== undefined &&
    safeEqual(header, expected) &&
    safeEqual(cookie, expected);
  if (!valid) throw forbidden('The CSRF token is missing or wrong.', 'CSRF_TOKEN_INVALID');
}
