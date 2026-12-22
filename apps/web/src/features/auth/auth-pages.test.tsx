import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/shared/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { meOf, problem, renderWithSession, unauthenticated } from '@/shared/session/test-utils';
import { ChangePasswordPage } from './components/change-password-page';
import { LoginPage } from './components/login-page';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/login', useRouter: () => ({ replace }) }));

beforeEach(() => window.history.replaceState(null, '', '/login'));
afterEach(() => {
  cleanup();
  replace.mockReset();
});

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } });

describe('LoginPage', () => {
  const signedOut = { getMe: () => Promise.reject(unauthenticated()) };

  it('sits in the Lightbox frame: logo, graphic and a heading beside the form', () => {
    renderWithSession(<LoginPage />, signedOut);
    expect(screen.getByRole('img', { name: 'Innovo' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Sign in' })).toBeTruthy();
    expect(document.querySelectorAll('svg circle')).toHaveLength(10);
  });

  it('asks for both fields before calling the API', () => {
    const login = vi.fn();
    renderWithSession(<LoginPage />, { ...signedOut, login });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your e-mail address.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it('signs in and goes to the page the visitor asked for', async () => {
    window.history.replaceState(null, '', '/login?next=%2Fsubmittals');
    const me = meOf('ENGINEER');
    const login = vi.fn(() => Promise.resolve(me));
    renderWithSession(<LoginPage />, { ...signedOut, login });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'Demo-Engineer-2026!');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/submittals'));
    expect(login).toHaveBeenCalledWith({ email: 'engineer@innovogroup.com', password: 'Demo-Engineer-2026!' });
  });

  it('sends a temporary password to change-password', async () => {
    const me = meOf('ENGINEER', { mustChangePassword: true });
    renderWithSession(<LoginPage />, { ...signedOut, login: () => Promise.resolve(me) });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'temporary');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/change-password'));
  });

  it('says only that e-mail or password is wrong', async () => {
    const login = () => Promise.reject(problem(401, 'INVALID_CREDENTIALS'));
    renderWithSession(<LoginPage />, { ...signedOut, login });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'nope');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Wrong e-mail or password.');
  });

  it('explains a locked account (423)', async () => {
    const login = () => Promise.reject(problem(423, 'ACCOUNT_LOCKED'));
    renderWithSession(<LoginPage />, { ...signedOut, login });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'nope');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('locked');
  });

  it('explains the sign-in rate limit (429) and a server that does not answer (D58)', async () => {
    renderWithSession(<LoginPage />, { ...signedOut, login: () => Promise.reject(problem(429, 'TOO_MANY_REQUESTS')) });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'nope');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Too many sign-in attempts');
    cleanup();
    const limited = () => Promise.reject(problem(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Try again in 4 minutes.'));
    renderWithSession(<LoginPage />, { ...signedOut, login: limited });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'nope');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Try again in 4 minutes.');
    cleanup();
    renderWithSession(<LoginPage />, { ...signedOut, login: () => Promise.reject(new TypeError('Failed to fetch')) });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'nope');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('server is not answering');
  });

  it('says the server is busy for SERVICE_BUSY (503 from a capacity guard), not that it is down', async () => {
    const busy = problem(503, 'SERVICE_BUSY', 'Retry in 5 s');
    renderWithSession(<LoginPage />, { ...signedOut, login: () => Promise.reject(busy) });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'nope');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toContain('The server is busy. Try again in a moment.');
  });

  it('lets the password be shown and hidden again (D61b)', async () => {
    renderWithSession(<LoginPage />, signedOut);
    fill('Password', 'secret');
    fireEvent.click(await screen.findByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('password');
  });

  it('moves a visitor who is already signed in on', async () => {
    renderWithSession(<LoginPage />, { ...signedOut, getMe: () => Promise.resolve(meOf('VIEWER')) });
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
  });
});

describe('ChangePasswordPage', () => {
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Save password' }));

  it('is the only way on after a temporary password, and returns to the app when saved', async () => {
    const changePassword = vi.fn(() => Promise.resolve());
    renderWithSession(<ChangePasswordPage />, {
      getMe: () => Promise.resolve(meOf('ENGINEER', { mustChangePassword: true })),
      changePassword,
    });
    expect(await screen.findByText('Choose your own password')).toBeTruthy();
    fill('Current password', 'temp-password-1');
    fill('^New password', 'Harbour-View-2031');
    fill('Confirm new password', 'Harbour-View-2031');
    submit();
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: 'temp-password-1',
      newPassword: 'Harbour-View-2031',
    });
  });

  it('offers a way out while the password is still temporary', async () => {
    const logout = vi.fn(() => Promise.resolve());
    renderWithSession(<ChangePasswordPage />, {
      getMe: () => Promise.resolve(meOf('ENGINEER', { mustChangePassword: true })),
      logout,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(logout).toHaveBeenCalled();
  });

  it('states the unmet rules of the policy and a repeat that does not match on Save (D61)', async () => {
    const changePassword = vi.fn();
    renderWithSession(<ChangePasswordPage />, { getMe: () => Promise.resolve(meOf('VIEWER')), changePassword });
    await screen.findByText('Your new password replaces the current one.');
    fill('Current password', 'old');
    fill('^New password', 'short');
    fill('Confirm new password', 'different');
    // Save stays enabled; the rules are stated when it is pressed.
    expect(screen.getByRole('button', { name: 'Save password' }).hasAttribute('disabled')).toBe(false);
    submit();
    const message = screen.getByText(/^The password needs: /);
    expect(message.textContent).toContain('at least 12 characters');
    expect(message.textContent).toContain('a digit');
    expect(screen.getByText('The two passwords do not match.')).toBeTruthy();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it('ticks each rule off as it is met, in words and for screen readers', async () => {
    renderWithSession(<ChangePasswordPage />, { getMe: () => Promise.resolve(meOf('VIEWER')) });
    const list = await screen.findByRole('list', { name: 'Password requirements' });
    const item = (label: string) => within(list).getByText(label).closest('li') as HTMLElement;
    expect(within(list).getAllByRole('listitem').slice(0, 4).map((li) => li.firstChild?.nextSibling?.firstChild?.textContent)).toEqual([
      'At least 12 characters',
      'A letter',
      'A digit',
      'A special character',
    ]);
    expect(item('A digit').dataset.met).toBe('false');
    expect(item('A digit').textContent).toContain('(not met)');
    fill('^New password', 'abc1');
    expect(item('A digit').dataset.met).toBe('true');
    expect(item('A digit').textContent).toContain('(met)');
    expect(item('At least 12 characters').dataset.met).toBe('false');
    expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain('A digit: met.');
  });

  it("shows the server's policy answer on New password (422 PASSWORD_TOO_WEAK)", async () => {
    const weak = new ApiError(422, '/auth/change-password', {
      type: 'about:blank', title: 'Password too weak', status: 422, code: 'PASSWORD_TOO_WEAK',
      errors: [{ path: 'newPassword', code: 'PASSWORD_TOO_WEAK', message: 'The password needs: not a common password' }],
    });
    renderWithSession(<ChangePasswordPage />, { getMe: () => Promise.resolve(meOf('VIEWER')), changePassword: () => Promise.reject(weak) });
    await screen.findByText('Your new password replaces the current one.');
    fill('Current password', 'old');
    fill('^New password', 'Harbour-View-2031');
    fill('Confirm new password', 'Harbour-View-2031');
    submit();
    expect(await screen.findByText('The password needs: not a common password')).toBeTruthy();
  });

  it('shows a failure it cannot place on a field as a danger note', async () => {
    renderWithSession(<ChangePasswordPage />, { getMe: () => Promise.resolve(meOf('VIEWER')), changePassword: () => Promise.reject(new Error('down')) });
    await screen.findByText('Your new password replaces the current one.');
    fill('Current password', 'old');
    fill('^New password', 'Harbour-View-2031');
    fill('Confirm new password', 'Harbour-View-2031');
    submit();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('The password could not be changed.');
    expect(alert.getAttribute('data-tone')).toBe('danger');
  });

  it('has a show / hide button on every password field (D61b)', async () => {
    renderWithSession(<ChangePasswordPage />, { getMe: () => Promise.resolve(meOf('VIEWER')) });
    await screen.findByText('Your new password replaces the current one.');
    const eyes = screen.getAllByRole('button', { name: 'Show password' });
    expect(eyes).toHaveLength(3);
    fireEvent.click(eyes[1] as HTMLElement);
    expect(screen.getByLabelText(/^New password/).getAttribute('type')).toBe('text');
    expect(screen.getByLabelText(/^Current password/).getAttribute('type')).toBe('password');
  });

  it('shows a wrong current password on its field', async () => {
    const changePassword = () => Promise.reject(problem(401, 'INVALID_CREDENTIALS'));
    renderWithSession(<ChangePasswordPage />, { getMe: () => Promise.resolve(meOf('VIEWER')), changePassword });
    await screen.findByText('Your new password replaces the current one.');
    fill('Current password', 'old');
    fill('^New password', 'Harbour-View-2031');
    fill('Confirm new password', 'Harbour-View-2031');
    submit();
    expect(await screen.findByText('The current password is wrong.')).toBeTruthy();
  });
});
