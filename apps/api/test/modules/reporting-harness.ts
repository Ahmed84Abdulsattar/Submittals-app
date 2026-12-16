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

export const options: CommonOptions = {
  nodeEnv: 'test',
  cookieSecure: true,
  sessionIdleMinutes: 30,
  csrfSecret: 'k'.repeat(32),
  allowedOrigins: [],
  docsEnabled: false,
  logLevel: 'silent',
};
const ROLES = { admin: 'ADMIN', engineer: 'ENGINEER', viewer: 'VIEWER' } as const;
const userOf = (role: SessionUser['role']): SessionUser => ({
  id: randomUUID(),
  email: `${role}@innovogroup.com`,
  name: role,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
});
export const USERS = new Map(Object.values(ROLES).map((role) => [role, userOf(role)]));

export const sessions: SessionStore = {
  findByTokenHash: (hash) => {
    for (const [role, user] of USERS)
      if (sha256(role) === hash)
        return Promise.resolve({ id: role, user, expiresAt: new Date(Date.now() + 600_000), createdAt: new Date(), lastSeenAt: new Date() });
    return Promise.resolve(null);
  },
  extend: () => Promise.resolve(),
};

/** Cookies (and, for writes, the CSRF header) of a signed-in user of the role. */
export const as = (role: keyof typeof ROLES, write = false): Record<string, string> => {
  const token = ROLES[role];
  const csrf = new SessionCookies(options).csrfTokenFor(sha256(token));
  return { cookie: `${SESSION_COOKIE}=${token}; ${CSRF_COOKIE}=${csrf}`, ...(write ? { [CSRF_HEADER]: csrf } : {}) };
};
