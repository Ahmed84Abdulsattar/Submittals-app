import { ApiError, CSRF_TOKEN_INVALID } from './errors';

/**
 * How a session ends from the browser's point of view:
 * - `expired`: 401 UNAUTHENTICATED (idle timeout, disabled account, password reset) on anything but `me`.
 * - `csrf`: 403 with rule CSRF_TOKEN_INVALID: the session row still exists but its CSRF token no longer matches
 *   (the API's SESSION_SECRET changed). Reads still work, so the app must sign out to get a fresh token at login.
 * A plain 403 FORBIDDEN (missing permission) and 401 INVALID_CREDENTIALS (wrong password) are not session ends.
 */
export type SessionEnd = 'expired' | 'csrf' | null;

export function sessionEndOf(error: unknown): SessionEnd {
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'UNAUTHENTICATED') return 'expired';
  if (error.status === 403 && error.reason.code === CSRF_TOKEN_INVALID) return 'csrf';
  return null;
}

type Listener = () => void;
const listeners = new Set<Listener>();
const QUIET_MS = 5_000;
let lastAnnounced = -Infinity;

/** Tells the UI (one toast) that the session ended. Parallel failures within a few seconds announce once. */
export function announceSessionEnded(now: number = Date.now()): void {
  if (now - lastAnnounced < QUIET_MS) return;
  lastAnnounced = now;
  listeners.forEach((listener) => listener());
}

/** Subscribes to session-end announcements; returns the unsubscribe function. */
export function onSessionEnded(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test helper: forget the last announcement so the next one is not deduplicated. */
export function resetSessionEndedAnnouncements(): void {
  lastAnnounced = -Infinity;
}
