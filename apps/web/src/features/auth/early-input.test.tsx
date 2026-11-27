import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { ToastProvider } from '@innovo/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type ApiClient } from '@/shared/api';
import { mockClient } from '@/shared/project/test-utils';
import { meOf, unauthenticated } from '@/shared/session/test-utils';
import { ChangePasswordPage } from './components/change-password-page';
import { LoginPage } from './components/login-page';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/login', useRouter: () => ({ replace }) }));

beforeEach(() => window.history.replaceState(null, '', '/login'));
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  replace.mockReset();
});

const withProviders = (ui: ReactElement, methods: Partial<ApiClient>) => (
  <ApiProvider client={mockClient(methods)}>
    <ToastProvider>{ui}</ToastProvider>
  </ApiProvider>
);

const field = (container: HTMLElement, label: RegExp) => within(container).getByLabelText(label) as HTMLInputElement;

/**
 * The real situation: the server HTML is on screen, the user types into it (the DOM value changes, React has no
 * state yet), then React hydrates the same tree. `typed` sets the DOM values before hydration.
 */
function hydrateAfterTyping(ui: ReactElement, typed: (container: HTMLElement) => void) {
  const container = document.createElement('div');
  container.innerHTML = renderToString(ui);
  document.body.appendChild(container);
  typed(container);
  return render(ui, { container, hydrate: true });
}

describe('text typed before hydration (WebKit, slow devices)', () => {
  it('sign-in keeps the e-mail and password and submits them', async () => {
    const login = vi.fn(() => Promise.resolve(meOf('ENGINEER')));
    const methods = { getMe: () => Promise.reject(unauthenticated()), demoAccounts: () => Promise.resolve([]), login };
    const { container } = hydrateAfterTyping(withProviders(<LoginPage />, methods), (c) => {
      field(c, /Email/).value = 'engineer@innovogroup.com';
      field(c, /Password/).value = 'Demo-Engineer-2026!';
    });
    // The 401 of /me re-renders the form: a controlled '' would wipe the DOM value here.
    await waitFor(() => expect(field(container, /Email/).value).toBe('engineer@innovogroup.com'));
    expect(field(container, /Password/).value).toBe('Demo-Engineer-2026!');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(login).toHaveBeenCalled());
    expect(login).toHaveBeenCalledWith({ email: 'engineer@innovogroup.com', password: 'Demo-Engineer-2026!' });
    expect(screen.queryByText('Enter your e-mail address.')).toBeNull();
  });

  it('sign-in still takes later typing after an early e-mail', async () => {
    const login = vi.fn(() => Promise.resolve(meOf('ENGINEER')));
    const methods = { getMe: () => Promise.reject(unauthenticated()), demoAccounts: () => Promise.resolve([]), login };
    const { container } = hydrateAfterTyping(withProviders(<LoginPage />, methods), (c) => {
      field(c, /Email/).value = 'engineer@innovogroup.com';
    });
    fireEvent.change(field(container, /Password/), { target: { value: 'typed-after' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'engineer@innovogroup.com', password: 'typed-after' }));
  });

  it('change password keeps all three fields, the checklist reflects the early new password', async () => {
    const changePassword = vi.fn(() => Promise.resolve());
    const methods = { getMe: () => Promise.resolve(meOf('VIEWER')), changePassword };
    const { container } = hydrateAfterTyping(withProviders(<ChangePasswordPage />, methods), (c) => {
      field(c, /^Current password/).value = 'old-password-1';
      field(c, /^New password/).value = 'Harbour-View-2031';
      field(c, /^Confirm new password/).value = 'Harbour-View-2031';
    });
    await screen.findByText('Your new password replaces the current one.');
    const list = screen.getByRole('list', { name: 'Password requirements' });
    expect(within(list).getByText('A digit').closest('li')?.dataset.met).toBe('true');
    expect(within(list).getByText('At least 12 characters').closest('li')?.dataset.met).toBe('true');
    expect(field(container, /^New password/).value).toBe('Harbour-View-2031');
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() =>
      expect(changePassword).toHaveBeenCalledWith({ currentPassword: 'old-password-1', newPassword: 'Harbour-View-2031' }),
    );
  });
});
