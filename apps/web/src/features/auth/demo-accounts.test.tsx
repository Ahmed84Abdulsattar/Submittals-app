import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithSession, unauthenticated } from '@/shared/session/test-utils';
import { LoginPage } from './components/login-page';

vi.mock('next/navigation', () => ({ usePathname: () => '/login', useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});
const signedOut = { getMe: () => Promise.reject(unauthenticated()) };
const viewer = { name: 'Victor Viewer', email: 'viewer@example.test', role: 'VIEWER' as const, password: 'Demo-Viewer-2026!' };

describe('demo accounts on the login page', () => {
  it('lists what the API offers (the mock)', async () => {
    renderWithSession(<LoginPage />, { ...signedOut, demoAccounts: () => Promise.resolve([viewer]) });
    const toggle = await screen.findByRole('button', { name: 'Demo accounts' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.querySelector('svg')).toBeTruthy();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Victor Viewer: viewer@example.test' })).toBeTruthy();
  });

  it('renders nothing when the API offers none (live mode) or the call fails', async () => {
    renderWithSession(<LoginPage />, { ...signedOut, demoAccounts: () => Promise.resolve([]) });
    await screen.findByRole('button', { name: 'Sign in' });
    expect(screen.queryByText('Demo accounts')).toBeNull();
    cleanup();
    renderWithSession(<LoginPage />, { ...signedOut, demoAccounts: () => Promise.reject(new Error('live')) });
    await screen.findByRole('button', { name: 'Sign in' });
    expect(screen.queryByText('Demo accounts')).toBeNull();
    expect(screen.queryByText(/Demo-/)).toBeNull();
  });

  it('never asks and never shows them in a live build, whatever the API answers (D58)', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_MODE', 'live');
    const demoAccounts = vi.fn(() => Promise.resolve([viewer]));
    renderWithSession(<LoginPage />, { ...signedOut, demoAccounts });
    await screen.findByRole('button', { name: 'Sign in' });
    expect(demoAccounts).not.toHaveBeenCalled();
    expect(screen.queryByText('Demo accounts')).toBeNull();
  });
});
