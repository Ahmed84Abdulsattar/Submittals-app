import type { EndpointAccess, Role } from '@innovo/contracts';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../logging/logger';
import type { CommonOptions } from '../options';
import { ProblemException } from '../problem/problem.exception';
import { AuthGuard } from './auth.guard';
import type { ProjectAccessStatus, SessionRecord, SessionUser } from './ports';
import { CSRF_COOKIE, CSRF_HEADER, SESSION_COOKIE, SessionCookies, sha256 } from './session-cookie';

const options: CommonOptions = {
  env: 'test',
  logLevel: 'silent',
  http: { allowedOrigins: [], docsEnabled: false },
  auth: { sessionSecret: 'x'.repeat(32), sessionIdleMinutes: 30, cookieSecure: true },
};
const cookies = new SessionCookies(options);
const TOKEN = 'session-token-1';

interface World {
  access?: EndpointAccess;
  role?: Role;
  userStatus?: SessionUser['status'];
  mustChangePassword?: boolean;
  expired?: boolean;
  noSession?: boolean;
  method?: string;
  path?: string;
  projectId?: string;
  projectStatus?: ProjectAccessStatus | null;
  member?: boolean;
  csrf?: 'ok' | 'missing' | 'wrong';
  origin?: string;
  lastSeenMsAgo?: number;
  /** Sign-in this long ago (absolute lifetime, default 12 h). */
  signedInMsAgo?: number;
}

function setup(world: World) {
  const user: SessionUser = {
    id: 'u1',
    email: 'a@innovogroup.com',
    name: 'A',
    role: world.role ?? 'ENGINEER',
    status: world.userStatus ?? 'ACTIVE',
    mustChangePassword: world.mustChangePassword ?? false,
  };
  const record: SessionRecord = {
    id: 's1',
    user,
    expiresAt: new Date(Date.now() + (world.expired ? -1000 : 600_000)),
    lastSeenAt: new Date(Date.now() - (world.lastSeenMsAgo ?? 1000)),
    createdAt: new Date(Date.now() - (world.signedInMsAgo ?? 1000)),
  };
  const extend = vi.fn().mockResolvedValue(undefined);
  const guard = new AuthGuard(
    { getAllAndOverride: () => world.access } as unknown as Reflector,
    cookies,
    options,
    {
      findByTokenHash: (hash: string) =>
        Promise.resolve(!world.noSession && hash === sha256(TOKEN) ? record : null),
      extend,
    },
    {
      statusOf: () =>
        Promise.resolve(world.projectStatus === undefined ? 'ACTIVE' : world.projectStatus),
      isMember: () => Promise.resolve(world.member ?? true),
      visibleProjectIds: () => Promise.resolve(['p1']),
    },
    createLogger({ logLevel: 'silent' }),
  );
  const csrf = cookies.csrfTokenFor(sha256(TOKEN));
  const headers: Record<string, string> = {
    cookie: [
      `${SESSION_COOKIE}=${TOKEN}`,
      ...(world.csrf === 'missing'
        ? []
        : [`${CSRF_COOKIE}=${world.csrf === 'wrong' ? 'bad' : csrf}`]),
    ].join('; '),
    host: 'api.test',
  };
  if (world.csrf !== 'missing') headers[CSRF_HEADER] = world.csrf === 'wrong' ? 'bad' : csrf;
  if (world.origin !== undefined) headers['origin'] = world.origin;
  const request = {
    method: world.method ?? 'GET',
    path: world.path ?? '/api/projects/p1/submittals',
    headers,
    header: (name: string) => headers[name.toLowerCase()],
    params: world.projectId === undefined ? {} : { projectId: world.projectId },
  } as unknown as Request;
  const cookie = vi.fn();
  const response = { cookie };
  const context = {
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
  return { guard, context, request, extend, cookie };
}

async function codeOf(world: World): Promise<string> {
  const { guard, context } = setup(world);
  try {
    await guard.canActivate(context);
  } catch (error) {
    if (error instanceof ProblemException) return error.code;
    throw error;
  }
  return 'OK';
}

describe('AuthGuard absolute session lifetime', () => {
  const HOUR = 3_600_000;

  it('ends a session 12 h after sign-in however active it is', async () => {
    expect(await codeOf({ access: 'session', signedInMsAgo: 11 * HOUR })).toBe('OK');
    expect(await codeOf({ access: 'session', signedInMsAgo: 12 * HOUR + 1000 })).toBe('UNAUTHENTICATED');
  });

  it('never slides the expiry past the absolute end', async () => {
    const { guard, context, extend } = setup({ access: 'session', signedInMsAgo: 12 * HOUR - 10 * 60_000, lastSeenMsAgo: 120_000 });
    await guard.canActivate(context);
    const [, expiresAt] = extend.mock.calls[0] as [string, Date, Date];
    // Idle would give now + 30 min; the absolute end is in 10 min.
    expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(10 * 60_000 + 1000);
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
  });
});

describe('AuthGuard', () => {
  it('lets public routes through without a session', async () => {
    expect(await codeOf({ access: 'public', noSession: true })).toBe('OK');
  });

  it('refuses a route that declares no access (fail closed)', async () => {
    expect(await codeOf({})).toBe('FORBIDDEN');
  });

  it('answers 401 without a session, with an expired one, and for a disabled account', async () => {
    expect(await codeOf({ access: 'submittals:read', noSession: true })).toBe('UNAUTHENTICATED');
    expect(await codeOf({ access: 'submittals:read', expired: true })).toBe('UNAUTHENTICATED');
    expect(await codeOf({ access: 'submittals:read', userStatus: 'DISABLED' })).toBe(
      'UNAUTHENTICATED',
    );
  });

  it('checks the role permission: viewer cannot work, only the technical manager can correct', async () => {
    expect(await codeOf({ access: 'sync:run', role: 'VIEWER' })).toBe('FORBIDDEN');
    expect(await codeOf({ access: 'submittal:correct', role: 'ADMIN' })).toBe('FORBIDDEN');
    expect(await codeOf({ access: 'submittal:correct', role: 'TECHNICAL_MANAGER' })).toBe('OK');
    expect(await codeOf({ access: 'users:manage', role: 'ENGINEER' })).toBe('FORBIDDEN');
  });

  it('allows a session-only route for any signed-in user', async () => {
    expect(await codeOf({ access: 'session', role: 'VIEWER', path: '/api/me' })).toBe('OK');
  });

  it('limits a user with a temporary password to me, change-password and logout', async () => {
    const base = { access: 'session' as const, mustChangePassword: true };
    expect(await codeOf({ ...base, path: '/api/me' })).toBe('OK');
    expect(await codeOf({ ...base, path: '/api/auth/logout', method: 'POST' })).toBe('OK');
    expect(await codeOf({ ...base, path: '/api/auth/change-password', method: 'POST' })).toBe('OK');
    expect(await codeOf({ ...base, path: '/api/app-config' })).toBe('PASSWORD_CHANGE_REQUIRED');
    expect(await codeOf({ access: 'submittals:read', mustChangePassword: true })).toBe(
      'PASSWORD_CHANGE_REQUIRED',
    );
  });

  describe('project scoping', () => {
    const base = { access: 'submittals:read' as const, projectId: 'p1' };

    it('lets a member of an active project in and attaches the scope', async () => {
      const { guard, context, request } = setup(base);
      await guard.canActivate(context);
      expect(request.auth?.projectId).toBe('p1');
      expect(await request.auth?.visibleProjectIds()).toEqual(['p1']);
    });

    it('answers 404 for a non-member, an unknown project and a pending project', async () => {
      expect(await codeOf({ ...base, member: false })).toBe('NOT_FOUND');
      expect(await codeOf({ ...base, projectStatus: null })).toBe('NOT_FOUND');
      expect(await codeOf({ ...base, projectStatus: 'PENDING' })).toBe('NOT_FOUND');
    });

    it('lets an admin reach any existing project, pending included, but not a missing one', async () => {
      const admin = { ...base, role: 'ADMIN' as const, member: false };
      expect(await codeOf({ ...admin, projectStatus: 'PENDING' })).toBe('OK');
      expect(await codeOf({ ...admin, projectStatus: null })).toBe('NOT_FOUND');
    });

    it('checks the permission before the project', async () => {
      expect(await codeOf({ ...base, access: 'sync:run', role: 'VIEWER', member: false })).toBe(
        'FORBIDDEN',
      );
    });
  });

  describe('writes', () => {
    const base = { access: 'comments:write' as const, method: 'POST' };

    it('need the CSRF header and cookie', async () => {
      expect(await codeOf(base)).toBe('OK');
      expect(await codeOf({ ...base, csrf: 'missing' })).toBe('FORBIDDEN');
      expect(await codeOf({ ...base, csrf: 'wrong' })).toBe('FORBIDDEN');
    });

    it('except logout, so a session with a stale token can still end', async () => {
      const logout = { access: 'session' as const, method: 'POST', path: '/api/auth/logout' };
      expect(await codeOf({ ...logout, csrf: 'wrong' })).toBe('OK');
      expect(await codeOf({ ...logout, csrf: 'missing' })).toBe('OK');
      expect(await codeOf({ ...logout, csrf: 'wrong', origin: 'https://evil.example' })).toBe(
        'FORBIDDEN',
      );
      expect(await codeOf({ ...base, path: '/api/auth/change-password', csrf: 'wrong' })).toBe(
        'FORBIDDEN',
      );
    });

    it('do not need it for reads', async () => {
      expect(await codeOf({ access: 'comments:read', csrf: 'missing' })).toBe('OK');
    });

    it('refuse a foreign Origin, also on public routes', async () => {
      expect(await codeOf({ ...base, origin: 'https://evil.example' })).toBe('FORBIDDEN');
      expect(
        await codeOf({ access: 'public', method: 'POST', origin: 'https://evil.example' }),
      ).toBe('FORBIDDEN');
      expect(await codeOf({ ...base, origin: 'https://api.test' })).toBe('OK');
    });
  });

  it('slides the session only when it was not touched recently', async () => {
    const fresh = setup({ access: 'submittals:read', lastSeenMsAgo: 1000 });
    await fresh.guard.canActivate(fresh.context);
    expect(fresh.extend).not.toHaveBeenCalled();
    const stale = setup({ access: 'submittals:read', lastSeenMsAgo: 120_000 });
    await stale.guard.canActivate(stale.context);
    expect(stale.extend).toHaveBeenCalledOnce();
  });

  it('re-issues both cookies with the slid lifetime, so the browser keeps them as long as the session lives', async () => {
    const fresh = setup({ access: 'session', lastSeenMsAgo: 1000 });
    await fresh.guard.canActivate(fresh.context);
    expect(fresh.cookie).not.toHaveBeenCalled();
    const stale = setup({ access: 'session', lastSeenMsAgo: 120_000 });
    await stale.guard.canActivate(stale.context);
    const calls = stale.cookie.mock.calls as [string, string, { maxAge: number; httpOnly: boolean }][];
    expect(calls.map(([name]) => name)).toEqual([SESSION_COOKIE, CSRF_COOKIE]);
    expect(calls[0]?.[1]).toBe(TOKEN);
    expect(calls[1]?.[1]).toBe(cookies.csrfTokenFor(sha256(TOKEN)));
    for (const [, , flags] of calls) expect(Math.abs(flags.maxAge - 30 * 60_000)).toBeLessThan(5000);
    // Near the absolute end, the cookie lasts only until it.
    const ending = setup({ access: 'session', lastSeenMsAgo: 120_000, signedInMsAgo: 12 * 3_600_000 - 5 * 60_000 });
    await ending.guard.canActivate(ending.context);
    const [, , flags] = ending.cookie.mock.calls[0] as [string, string, { maxAge: number }];
    expect(flags.maxAge).toBeLessThanOrEqual(5 * 60_000);
    expect(flags.maxAge).toBeGreaterThan(4 * 60_000);
  });
});
