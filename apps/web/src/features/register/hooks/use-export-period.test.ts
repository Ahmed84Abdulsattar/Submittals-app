import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiWrapper } from '@/shared/api/test-api';
import { configWith } from '../test/harness';
import { useExportPeriod } from './use-export-period';

/** The business day comes from the server's settings (GET /app-config). */
const wrapper = apiWrapper({ getAppConfig: () => Promise.resolve(configWith(true)) });

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-18T10:00:00Z'), toFake: ['Date'] }));
afterEach(() => vi.useRealTimers());

describe('useExportPeriod', () => {
  it('starts on the whole project, with the current month ready in both pickers', () => {
    const { result } = renderHook(() => useExportPeriod(), { wrapper });
    expect(result.current.period).toEqual({ kind: 'whole' });
    expect(result.current.from).toBe('2026-12');
    expect(result.current.to).toBe('2026-12');
    expect(result.current.fromMonths).toHaveLength(36);
  });

  it('switches to months and back, keeping the months chosen', () => {
    const { result } = renderHook(() => useExportPeriod(), { wrapper });
    act(() => result.current.setKind('months'));
    act(() => result.current.setFrom('2026-09'));
    expect(result.current.period).toEqual({ kind: 'months', from: '2026-09', to: '2026-12' });
    act(() => result.current.setKind('whole'));
    expect(result.current.period).toEqual({ kind: 'whole' });
    act(() => result.current.setKind('months'));
    expect(result.current.period).toEqual({ kind: 'months', from: '2026-09', to: '2026-12' });
  });

  it('offers To only from From on, and moves To with a later From', () => {
    const { result } = renderHook(() => useExportPeriod('2026-06'), { wrapper });
    act(() => result.current.setKind('months'));
    act(() => result.current.setFrom('2026-08'));
    act(() => result.current.setTo('2026-09'));
    expect(result.current.toMonths).toEqual(['2026-12', '2026-11', '2026-10', '2026-09', '2026-08']);
    act(() => result.current.setFrom('2026-11'));
    expect(result.current.period).toEqual({ kind: 'months', from: '2026-11', to: '2026-11' });
    expect(result.current.fromMonths.at(-1)).toBe('2026-06');
  });
});
