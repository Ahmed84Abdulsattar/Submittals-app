import { randomUUID } from 'node:crypto';
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  SESSION_COOKIE,
  SessionCookies,
  sha256,
  type CommonOptions,
  type SessionStore,
  type SessionUser,
} from '../../src/common';

/**
 * Sessions without the identity module: a fixed user per session token, valid for ten minutes. For tests that boot one
 * controller with CommonModule and need signed-in callers of given roles.
 */
type Role = SessionUser['role'];

export const stubUser = (role: Role, id: string = randomUUID()): SessionUser => ({
  id,
  email: `${role.toLowerCase()}@innovogroup.com`,
  name: role,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
});

/** A session store that knows exactly the sessions of `byToken`. */
export function stubSessions(byToken: ReadonlyMap<string, SessionUser>): SessionStore {
  return {
    findByTokenHash: (hash) => {
      for (const [token, user] of byToken)
        if (sha256(token) === hash)
          return Promise.resolve({ id: token, user, expiresAt: new Date(Date.now() + 600_000), createdAt: new Date(), lastSeenAt: new Date() });
      return Promise.resolve(null);
    },
    extend: () => Promise.resolve(),
  };
}

/** The session and CSRF cookies of `token`, plus the CSRF header for a write. */
export function sessionHeaders(options: CommonOptions, token: string, write = false): Record<string, string> {
  const csrf = new SessionCookies(options).csrfTokenFor(sha256(token));
  return { cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`, ...(write ? { [CSRF_HEADER]: csrf } : {}) };
}

/**
 * One user per role, whose session token is the role name. `users` maps the role to the user, `as(key, write)` gives
 * the request headers of that user.
 */
export function sessionStub<K extends string>(
  roles: Readonly<Record<K, Role>>,
  options: CommonOptions,
  idOf: (role: Role) => string = () => randomUUID(),
) {
  const users = new Map<string, SessionUser>(Object.values<Role>(roles).map((role) => [role, stubUser(role, idOf(role))]));
  return {
    users,
    sessions: stubSessions(users),
    as: (key: K, write = false): Record<string, string> => sessionHeaders(options, roles[key], write),
  };
}
