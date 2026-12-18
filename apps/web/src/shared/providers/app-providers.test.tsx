import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AppProviders } from './app-providers';

vi.mock('next/navigation', () => ({ usePathname: () => '/login', useRouter: () => ({ replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('asks the API for nothing by itself, so a signed-out visit of the sign-in page sends no refused requests', async () => {
  const fetched = vi.fn(() => Promise.reject(new Error('not expected')));
  vi.stubGlobal('fetch', fetched);
  render(<AppProviders>Sign in</AppProviders>);
  expect(await screen.findByText('Sign in')).toBeTruthy();
  expect(fetched).not.toHaveBeenCalled();
});
