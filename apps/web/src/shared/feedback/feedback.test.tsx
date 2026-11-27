import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, isApiUnreachable } from '../api';
import { AuthGate } from '../session';
import { problem, renderWithSession } from '../session/test-utils';
import { referenceOf } from './reference';
import { ApiOfflineScreen, ErrorScreen, NotFoundScreen } from './screens';

vi.mock('next/navigation', () => ({ usePathname: () => '/submittals', useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('404 screen', () => {
  it('is a page with one heading and a way back to the dashboard', () => {
    render(<NotFoundScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Innovo' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the dashboard' }).getAttribute('href')).toBe('/');
  });
});

describe('error screen', () => {
  it('says "Something went wrong — try again", shows the reference and never the message or stack', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = Object.assign(new Error('SELECT * FROM secrets failed at db.ts:42'), { digest: '1234567890' });
    render(<ErrorScreen error={error} onRetry={() => undefined} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Something went wrong — try again' })).toBeTruthy();
    expect(screen.getByTestId('error-reference').textContent).toBe('1234567890');
    expect(document.body.textContent).not.toContain('SELECT');
    expect(document.body.textContent).not.toContain('db.ts');
    // The browser console has the full error under the same reference.
    expect(log).toHaveBeenCalledWith('[1234567890]', error);
  });

  it('retries on request', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const retry = vi.fn();
    render(<ErrorScreen error="boom" onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('gives a browser-side error a short reference of its own', () => {
    expect(referenceOf(new Error('x'))).toMatch(/^web-[0-9a-f]{8}$/);
    expect(referenceOf({ digest: 'abc' })).toBe('abc');
    // An API failure is quoted by the API's own request id (x-request-id).
    expect(referenceOf(new ApiError(500, '/me', null, '7f1c2d3e-req'))).toBe('7f1c2d3e-req');
    expect(referenceOf(new ApiError(500, '/me'))).toMatch(/^web-/);
  });
});

describe('server unavailable', () => {
  it('recognises a network failure and a 502 / 503 / 504, not a refusal', () => {
    expect(isApiUnreachable(new TypeError('Failed to fetch'))).toBe(true);
    expect(isApiUnreachable(new ApiError(502, '/me'))).toBe(true);
    expect(isApiUnreachable(new ApiError(504, '/me'))).toBe(true);
    expect(isApiUnreachable(new ApiError(500, '/me'))).toBe(false);
    expect(isApiUnreachable(new ApiError(403, '/me'))).toBe(false);
  });

  it('offers a retry', () => {
    const retry = vi.fn();
    render(<ApiOfflineScreen onRetry={retry} />);
    expect(screen.getByRole('heading', { level: 1, name: 'We cannot reach the Submittals server' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('replaces the session check failure when the API is down', async () => {
    let calls = 0;
    const getMe = () => {
      calls += 1;
      return Promise.reject(problem(502, 'INTERNAL', 'The Submittals server could not be reached.'));
    };
    renderWithSession(<AuthGate>Register</AuthGate>, { getMe });
    expect(await screen.findByRole('heading', { name: 'We cannot reach the Submittals server' }, { timeout: 4000 })).toBeTruthy();
    const before = calls;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(calls).toBeGreaterThan(before));
    expect(screen.queryByText('Register')).toBeNull();
  });
});
