import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { ApiProvider } from '../api';
import { apiOf } from '../api/test-api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decideAccess } from './access';
import { AuthGate } from './auth-gate';
import { can } from './permissions';
import { loginPathFor, safeNextPath } from './routes';
import { meOf, renderWithSession, unauthenticated } from './test-utils';

const replace = vi.fn();
let pathname = '/submittals';
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace }),
}));

beforeEach(() => {
  replace.mockReset();
  pathname = '/submittals';
});
afterEach(cleanup);

describe('decideAccess', () => {
  const base = { me: undefined, isLoading: false, unauthenticated: false };

  it('waits while the session loads, except on /login', () => {
    expect(decideAccess({ ...base, pathname: '/', isLoading: true })).toEqual({ kind: 'wait' });
    expect(decideAccess({ ...base, pathname: '/login', isLoading: true })).toEqual({ kind: 'allow' });
  });

  it('sends a signed-out visitor to /login', () => {
    expect(decideAccess({ ...base, pathname: '/', unauthenticated: true })).toEqual({
      kind: 'redirect',
      to: 'login',
    });
  });

  it('forces a temporary password to be changed first', () => {
    const me = meOf('ENGINEER', { mustChangePassword: true });
    expect(decideAccess({ ...base, me, pathname: '/submittals' })).toEqual({
      kind: 'redirect',
      to: '/change-password',
    });
    expect(decideAccess({ ...base, me, pathname: '/change-password' })).toEqual({ kind: 'allow' });
  });
});

describe('route helpers', () => {
  it('only follows same-origin in-app paths after sign-in', () => {
    const origin = 'http://localhost:3000';
    expect(safeNextPath('/submittals?x=1#top', origin)).toBe('/submittals?x=1#top');
    for (const hostile of [
      '//evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      '/' + String.fromCharCode(92) + 'evil.com',
      '/' + String.fromCharCode(9) + '/evil.com',
      String.fromCharCode(92, 92) + 'evil.com',
      '/login',
      null,
    ]) {
      expect(safeNextPath(hostile, origin)).toBe('/');
    }
    // Encoded forms stay literal path text on our own origin: they cannot leave it.
    expect(safeNextPath('/%5Cevil.com', origin)).toBe('/%5Cevil.com');
    expect(safeNextPath('/%09/evil.com', origin)).toBe('/%09/evil.com');
  });

  it('remembers where the visitor was going', () => {
    expect(loginPathFor('/submittals', '?page=2')).toBe('/login?next=%2Fsubmittals%3Fpage%3D2');
    expect(loginPathFor('/', '')).toBe('/login');
  });

  it('checks a permission on the user', () => {
    expect(can(meOf('ADMIN'), 'users:manage')).toBe(true);
    expect(can(meOf('VIEWER'), 'users:manage')).toBe(false);
    expect(can(undefined, 'users:manage')).toBe(false);
  });
});

describe('AuthGate', () => {
  it('asks for the project list together with the user on a page, and for nothing on the sign-in page', async () => {
    const methods = () => ({ getMe: vi.fn(() => new Promise<never>(() => undefined)), listProjects: vi.fn(() => Promise.resolve({ items: [] })) });
    const onPage = methods();
    const { unmount } = render(
      <ApiProvider client={apiOf(onPage)} prefetch>
        <AuthGate>Register</AuthGate>
      </ApiProvider>,
    );
    await waitFor(() => expect(onPage.listProjects).toHaveBeenCalledTimes(1));
    unmount();
    pathname = '/login';
    const onLogin = methods();
    render(
      <ApiProvider client={apiOf(onLogin)} prefetch>
        <AuthGate>Sign in</AuthGate>
      </ApiProvider>,
    );
    await screen.findByText('Sign in');
    expect(onLogin.listProjects).not.toHaveBeenCalled();
    pathname = '/submittals';
  });

  it('shows the screen to a signed-in user', async () => {
    renderWithSession(<AuthGate>Register</AuthGate>, { getMe: () => Promise.resolve(meOf('VIEWER')) });
    expect(await screen.findByText('Register')).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });

  it('redirects to /login on a 401 and hides the screen', async () => {
    renderWithSession(<AuthGate>Register</AuthGate>, { getMe: () => Promise.reject(unauthenticated()) });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login?next=%2Fsubmittals'));
    expect(screen.queryByText('Register')).toBeNull();
  });

  it('sends a temporary password to /change-password', async () => {
    renderWithSession(<AuthGate>Register</AuthGate>, {
      getMe: () => Promise.resolve(meOf('ENGINEER', { mustChangePassword: true })),
    });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/change-password'));
  });

  it('offers a retry instead of redirecting when the session check itself fails', async () => {
    renderWithSession(<AuthGate>Register</AuthGate>, {
      getMe: () => Promise.reject(new Error('network down')),
    });
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 })).toBeTruthy();
    expect(replace).not.toHaveBeenCalled();
  });
});
