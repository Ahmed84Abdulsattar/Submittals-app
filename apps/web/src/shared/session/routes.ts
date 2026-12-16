/** Routes of the sign-in flow (outside the main navigation). */
export const LOGIN_PATH = '/login';
export const CHANGE_PASSWORD_PATH = '/change-password';

/** Screens shown without the main navigation and the user menu. */
export const isAuthRoute = (pathname: string): boolean =>
  pathname === LOGIN_PATH || pathname === CHANGE_PASSWORD_PATH;

/**
 * The first path segment of every screen in src/app (a unit test keeps this list in step with the folders). A path
 * outside them can only be the 404 page.
 */
export const APP_SECTIONS: readonly string[] = [
  'change-password',
  'ideas',
  'import',
  'issues',
  'lessons',
  'look-ahead',
  'month-end',
  'login',
  'packages',
  'progress',
  'projects',
  'subcontractors',
  'submittals',
  'updates',
  'users',
];

/** True for the dashboard and every path under a screen of the app; false for an address that matches no screen. */
export function isAppRoute(pathname: string): boolean {
  const first = pathname.split('/').find((segment) => segment !== '');
  return first === undefined || APP_SECTIONS.includes(first);
}

/**
 * Shown without the side panel, the top bar and the session check: the sign-in screens, and the 404 page of an address
 * that matches no screen (it must read the same signed in and signed out, and reveals nothing).
 */
export const isBareRoute = (pathname: string): boolean => isAuthRoute(pathname) || !isAppRoute(pathname);

/**
 * Only same-origin in-app paths are followed after sign-in. The target is resolved the way a browser would
 * (backslashes, tabs and encodings included) and must stay on this origin; anything else means the home page.
 */
export function safeNextPath(next: string | null | undefined, origin: string = window.location.origin): string {
  if (!next) return '/';
  try {
    const url = new URL(next, origin);
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (url.origin !== origin || path.startsWith('//') || url.pathname === LOGIN_PATH) return '/';
    return path;
  } catch {
    return '/';
  }
}

export function loginPathFor(pathname: string, search: string): string {
  const target = `${pathname}${search}`;
  return target === '/' ? LOGIN_PATH : `${LOGIN_PATH}?next=${encodeURIComponent(target)}`;
}
