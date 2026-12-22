import type { CommonOptions } from '../../src/common';
import { sessionStub } from '../support/session-stub';

export const options: CommonOptions = {
  env: 'test',
  logLevel: 'silent',
  http: { allowedOrigins: [], docsEnabled: false },
  auth: { sessionSecret: 'k'.repeat(32), sessionIdleMinutes: 30, cookieSecure: true },
};
const ROLES = { admin: 'ADMIN', engineer: 'ENGINEER', viewer: 'VIEWER' } as const;
const stub = sessionStub(ROLES, options);
export const USERS = stub.users;
export const sessions = stub.sessions;

/** Cookies (and, for writes, the CSRF header) of a signed-in user of the role. */
export const as = stub.as;
