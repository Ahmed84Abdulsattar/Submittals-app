import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { AppConfig } from '@innovo/contracts';
import { apiWrapper } from '../api/test-api';
import { dayIn, useToday } from './use-today';

afterEach(cleanup);

const config = (today: string, businessTimeZone: string): AppConfig => ({
  allowLogEdits: true,
  sharepointConfigured: false,
  allowedEmailDomain: 'innovogroup.com',
  correctableFields: { SD: [], MS: [], AB: [] },
  today,
  businessTimeZone,
});

/** 21:30 UTC on the last day of a month is already the 1st of the next month in Dubai. */
const lateEvening = () => new Date('2026-12-31T21:30:00Z');

it('counts the day in the business time zone, not in UTC', () => {
  expect(dayIn('Asia/Dubai', lateEvening())).toBe('2027-01-01');
  expect(dayIn('UTC', lateEvening())).toBe('2026-12-31');
  expect(dayIn('Not/AZone', lateEvening())).toBeNull();
});

it('is the business day of the server settings', async () => {
  const wrapper = apiWrapper({ getAppConfig: () => Promise.resolve(config('2027-01-01', 'Asia/Dubai')) });
  const { result } = renderHook(() => useToday(lateEvening), { wrapper });
  await waitFor(() => expect(result.current).toBe('2027-01-01'));
});

it('takes the server day when the browser does not know the zone', async () => {
  const wrapper = apiWrapper({ getAppConfig: () => Promise.resolve(config('2027-01-01', 'Not/AZone')) });
  const { result } = renderHook(() => useToday(lateEvening), { wrapper });
  await waitFor(() => expect(result.current).toBe('2027-01-01'));
});
