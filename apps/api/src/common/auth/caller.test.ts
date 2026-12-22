import { describe, expect, it } from 'vitest';
import { callerOf, isAdmin } from './caller';
import type { RequestAuth } from './request-auth';

const authOf = (role: 'ADMIN' | 'TECHNICAL_MANAGER' | 'VIEWER', permissions: RequestAuth['permissions']): RequestAuth => ({
  sessionId: 's1',
  user: { id: 'u1', email: 'u1@innovogroup.com', name: 'User', role, status: 'ACTIVE', mustChangePassword: false },
  permissions,
  visibleProjectIds: () => Promise.resolve([]),
});

describe('the caller of a request', () => {
  it('is an admin only with the ADMIN role', () => {
    expect(isAdmin({ role: 'ADMIN' })).toBe(true);
    expect(isAdmin({ role: 'TECHNICAL_MANAGER' })).toBe(false);
  });

  it('carries the user id, the admin flag and the permissions of the role', () => {
    const caller = callerOf(authOf('TECHNICAL_MANAGER', ['submittal:correct']));
    expect(caller).toMatchObject({ userId: 'u1', isAdmin: false });
    expect(caller.permissions.has('submittal:correct')).toBe(true);
    expect(callerOf(authOf('ADMIN', [])).isAdmin).toBe(true);
  });
});
