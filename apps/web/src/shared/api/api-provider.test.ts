// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from './api-provider';
import { ApiError, SESSION_ENDED_MESSAGE } from './errors';
import { queryKeys } from './query-keys';
import { onSessionEnded, resetSessionEndedAnnouncements } from './session-end';

const unauthenticated = () =>
  new ApiError(401, '/me', {
    type: 'about:blank',
    title: 'Not signed in',
    status: 401,
    code: 'UNAUTHENTICATED',
  });

describe('session expiry handling', () => {
  it('signed-out getMe 401 does not refetch in a loop', async () => {
    const client = createQueryClient();
    const getMe = vi.fn(() => Promise.reject(unauthenticated()));
    await client
      .fetchQuery({ queryKey: queryKeys.me(), queryFn: getMe, retry: false })
      .catch(() => undefined);
    // Nothing is in flight any more: a refetch started by the 401 would still be fetching here.
    await vi.waitFor(() => expect(client.isFetching()).toBe(0));
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it('a 401 on another query refetches the signed-in user once, so the gate can redirect', async () => {
    const client = createQueryClient();
    const getMe = vi.fn(() => Promise.resolve({ id: 'u1' }));
    await client.fetchQuery({ queryKey: queryKeys.me(), queryFn: getMe });
    const observer = client.getQueryCache().find({ queryKey: queryKeys.me() });
    expect(observer).toBeDefined();
    await client
      .fetchQuery({
        queryKey: ['projects'],
        queryFn: () => Promise.reject(unauthenticated()),
        retry: false,
      })
      .catch(() => undefined);
    expect(client.getQueryState(queryKeys.me())?.isInvalidated).toBe(true);
  });

  it('a signed-out first visit (me answered 401) never announces a session end for other 401s', async () => {
    const client = createQueryClient();
    resetSessionEndedAnnouncements();
    const toast = vi.fn();
    const stop = onSessionEnded(toast);
    await client
      .fetchQuery({ queryKey: queryKeys.me(), queryFn: () => Promise.reject(unauthenticated()), retry: false })
      .catch(() => undefined);
    await client
      .fetchQuery({ queryKey: ['projects'], queryFn: () => Promise.reject(unauthenticated()), retry: false })
      .catch(() => undefined);
    stop();
    expect(toast).not.toHaveBeenCalled();
  });

  it('a 401 before me has answered (nobody signed in yet) is not a session end either', async () => {
    const client = createQueryClient();
    resetSessionEndedAnnouncements();
    const toast = vi.fn();
    const stop = onSessionEnded(toast);
    await client
      .fetchQuery({ queryKey: ['projects'], queryFn: () => Promise.reject(unauthenticated()), retry: false })
      .catch(() => undefined);
    stop();
    expect(toast).not.toHaveBeenCalled();
  });

  it('a wrong password (401 INVALID_CREDENTIALS) is not a session expiry', async () => {
    const client = createQueryClient();
    await client.fetchQuery({ queryKey: queryKeys.me(), queryFn: () => Promise.resolve({}) });
    const invalid = new ApiError(401, '/auth/login', {
      type: 'about:blank',
      title: 'Wrong',
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });
    await client
      .fetchQuery({ queryKey: ['x'], queryFn: () => Promise.reject(invalid), retry: false })
      .catch(() => undefined);
    expect(client.getQueryState(queryKeys.me())?.isInvalidated).toBe(false);
  });
});

const forbidden = (ruleCode?: string) =>
  new ApiError(403, '/projects/p1/comments', {
    type: 'about:blank',
    title: 'Not allowed',
    status: 403,
    code: 'FORBIDDEN',
    detail: ruleCode ? 'The CSRF token is missing or wrong.' : 'Missing permission comments:write.',
    ...(ruleCode
      ? { errors: [{ path: '', message: 'The CSRF token is missing or wrong.', code: ruleCode }] }
      : {}),
  });

async function failWrite(error: ApiError) {
  const logout = vi.fn(() => Promise.resolve());
  const client = createQueryClient({ logout });
  await client.fetchQuery({
    queryKey: queryKeys.me(),
    queryFn: () => Promise.resolve({ id: 'u1' }),
  });
  const toast = vi.fn();
  resetSessionEndedAnnouncements();
  const stop = onSessionEnded(toast);
  await client
    .getMutationCache()
    .build(client, { mutationFn: () => Promise.reject(error) })
    .execute(undefined)
    .catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 0));
  stop();
  return { logout, toast, meInvalidated: client.getQueryState(queryKeys.me())?.isInvalidated };
}

describe('a 403 on a write', () => {
  it('CSRF_TOKEN_INVALID ends the session: signs out, refetches me, one toast, clear reason', async () => {
    const error = forbidden('CSRF_TOKEN_INVALID');
    const { logout, toast, meInvalidated } = await failWrite(error);
    expect(logout).toHaveBeenCalledTimes(1);
    expect(meInvalidated).toBe(true);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(error.reason).toEqual({ code: 'CSRF_TOKEN_INVALID', message: SESSION_ENDED_MESSAGE });
  });

  it('a missing permission (plain FORBIDDEN) keeps the session and its reason', async () => {
    const error = forbidden();
    const { logout, toast, meInvalidated } = await failWrite(error);
    expect(logout).not.toHaveBeenCalled();
    expect(meInvalidated).toBe(false);
    expect(toast).not.toHaveBeenCalled();
    expect(error.reason).toEqual({
      code: 'FORBIDDEN',
      message: 'Missing permission comments:write.',
    });
  });
});

describe('query defaults (D52)', () => {
  it('does not refetch every query when the tab regains focus, and keeps answers fresh for a minute', () => {
    const queries = createQueryClient().getDefaultOptions().queries;
    expect(queries?.refetchOnWindowFocus).toBe(false);
    expect(queries?.staleTime).toBe(60_000);
  });
});
