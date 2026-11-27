import type { Me } from '@innovo/contracts';
import { CHANGE_PASSWORD_PATH, LOGIN_PATH, isAppRoute } from './routes';

export type Access =
  | { kind: 'allow' }
  | { kind: 'wait' }
  | { kind: 'redirect'; to: 'login' | typeof CHANGE_PASSWORD_PATH };

interface AccessInput {
  pathname: string;
  me: Me | undefined;
  isLoading: boolean;
  unauthenticated: boolean;
}

/**
 * What the app does with a visit: show it, wait for /me, or redirect. /login is always shown (the login page sends
 * a signed-in user on by itself); everything else needs a session, and a temporary password must be replaced first.
 */
export function decideAccess({ pathname, me, isLoading, unauthenticated }: AccessInput): Access {
  // /login, and the 404 page of an address that matches no screen, need no session.
  if (pathname === LOGIN_PATH || !isAppRoute(pathname)) return { kind: 'allow' };
  if (isLoading) return { kind: 'wait' };
  if (unauthenticated || !me) return { kind: 'redirect', to: 'login' };
  if (me.mustChangePassword && pathname !== CHANGE_PASSWORD_PATH) {
    return { kind: 'redirect', to: CHANGE_PASSWORD_PATH };
  }
  return { kind: 'allow' };
}
