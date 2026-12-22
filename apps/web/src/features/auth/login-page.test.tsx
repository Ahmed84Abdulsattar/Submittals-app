import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '@innovo/contracts';
import { problem, renderWithSession, unauthenticated } from '@/shared/session/test-utils';
import { LoginPage } from './components/login-page';
import { coverRadius, revealFrom } from './lib/reveal';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/login', useRouter: () => ({ replace }) }));

beforeEach(() => window.history.replaceState(null, '', '/login'));
afterEach(() => {
  cleanup();
  replace.mockReset();
});

const signedOut = { getMe: () => Promise.reject(unauthenticated()) };
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value } });

describe('Login (split composition, the rings open the app)', () => {
  it('shows the brand line beside the form and labels without asterisks', () => {
    renderWithSession(<LoginPage />, signedOut);
    expect(screen.getByText('Submittals for every Innovo project, in one register')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
    expect(screen.getByLabelText('Password').getAttribute('aria-required')).toBe('true');
    expect(document.body.textContent).not.toContain('*');
  });

  it('makes the button busy and unavailable while signing in (one request only), and gives it back on error', async () => {
    let fail: (e: unknown) => void = () => undefined;
    const login = vi.fn(() => new Promise<Me>((_resolve, reject) => (fail = reject)));
    renderWithSession(<LoginPage />, { ...signedOut, login });
    fill('Email', 'engineer@innovogroup.com');
    fill('Password', 'wrong-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' }).getAttribute('aria-busy')).toBe('true'));
    expect(screen.getByRole('button', { name: 'Sign in' }).getAttribute('aria-disabled')).toBe('true');
    expect(document.body.textContent).toContain('Signing in…');
    // Only the button shows progress: the brand rings stay still.
    expect(document.querySelector('[class*="ring-pulse"]')).toBeNull();
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form') as HTMLFormElement);
    expect(login).toHaveBeenCalledTimes(1);
    fail(problem(401, 'INVALID_CREDENTIALS'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Wrong e-mail or password.');
    // The shared inline note, danger tone.
    expect(alert.getAttribute('data-tone')).toBe('danger');
    expect(screen.getByRole('button', { name: 'Sign in' }).getAttribute('aria-busy')).toBeNull();
  });
});

describe('revealFrom', () => {
  it('covers the viewport from the farthest corner', () => {
    expect(coverRadius({ x: 0, y: 0 }, 300, 400)).toBe(500);
    expect(coverRadius({ x: 150, y: 200 }, 300, 400)).toBe(250);
  });

  it('just navigates without View Transitions (jsdom, reduced motion) or without an origin', () => {
    const go = vi.fn();
    revealFrom({ x: 10, y: 10 }, go);
    revealFrom(null, go);
    expect(go).toHaveBeenCalledTimes(2);
  });
});
