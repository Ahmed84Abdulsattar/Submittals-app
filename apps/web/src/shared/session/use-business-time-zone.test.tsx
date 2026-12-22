import { cleanup, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { settle } from '../api/test-api';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AppConfig } from '@innovo/contracts';
import { formatDateTime, formatTimeZone, setDefaultTimeZone } from '@innovo/ui';
import { AuthGate } from './auth-gate';
import { meOf, renderWithSession } from './test-utils';

vi.mock('next/navigation', () => ({ usePathname: () => '/submittals', useRouter: () => ({ replace: vi.fn() }) }));

beforeEach(() => setDefaultTimeZone('UTC'));
afterEach(() => {
  cleanup();
  setDefaultTimeZone('Asia/Dubai');
});

const config = { businessTimeZone: 'Asia/Dubai', today: '2026-12-21' } as AppConfig;
const Screen = () => <p>{`Saved ${formatDateTime('2026-10-19T09:00:00Z')} · ${formatTimeZone()}`}</p>;
const getMe = () => Promise.resolve(meOf('VIEWER'));

it('shows no date before the business time zone is known, then every time in it', async () => {
  let answer: (value: AppConfig) => void = () => undefined;
  const getAppConfig = vi.fn(() => new Promise<AppConfig>((resolve) => (answer = resolve)));
  renderWithSession(<AuthGate><Screen /></AuthGate>, { getMe, getAppConfig });
  await waitFor(() => expect(getAppConfig).toHaveBeenCalled());
  await settle();
  // The user is known; only the zone is missing.
  expect(screen.getByRole('status')).toBeTruthy();
  expect(screen.queryByText(/Saved/)).toBeNull();
  answer(config);
  expect(await screen.findByText('Saved 19 Oct 2026 · 13:00 · Times in Dubai')).toBeTruthy();
});

it('does not hold the screens when the configuration cannot be read: the times stay in the zone they name', async () => {
  renderWithSession(<AuthGate><Screen /></AuthGate>, { getMe, getAppConfig: () => Promise.reject(new Error('offline')) });
  expect(await screen.findByText('Saved 19 Oct 2026 · 09:00 · Times in UTC')).toBeTruthy();
});

it('waits through a retry: a slow or flaky first answer never shows UTC, and the screen is mounted once', async () => {
  const zones: string[] = [];
  const mounted = vi.fn();
  function Counted() {
    zones.push(formatTimeZone());
    useEffect(() => mounted(), []);
    return <p>shown</p>;
  }
  const getAppConfig = vi.fn().mockRejectedValueOnce(new Error('slow')).mockResolvedValue(config);
  renderWithSession(<AuthGate><Counted /></AuthGate>, { getMe, getAppConfig });
  expect(await screen.findByText('shown', {}, { timeout: 5000 })).toBeTruthy();
  expect(getAppConfig).toHaveBeenCalledTimes(2);
  expect(new Set(zones)).toEqual(new Set(['Times in Dubai']));
  expect(mounted).toHaveBeenCalledTimes(1);
});
