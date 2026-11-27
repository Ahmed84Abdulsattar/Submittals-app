import { act, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FAST_PATH_WINDOW_MS,
  PageEntrance,
  SETTLE_MS,
  entranceModeFor,
  entranceStep,
  resetEntranceHistory,
} from './page-entrance';

const css = readFileSync(resolve(__dirname, '../../entrance.css'), 'utf8');
const stage = () => screen.getByTestId('page').parentElement;

beforeEach(() => resetEntranceHistory());
afterEach(() => vi.useRealTimers());

describe('PageEntrance (section 14.4.2)', () => {
  it('runs the full entrance on a first visit, then settles so later content does not animate', () => {
    vi.useFakeTimers();
    render(
      <PageEntrance routeKey="/submittals">
        <div data-testid="page" />
      </PageEntrance>,
    );
    expect(stage()).toHaveAttribute('data-entrance', 'full');
    act(() => vi.advanceTimersByTime(SETTLE_MS));
    expect(stage()).toHaveAttribute('data-entrance', 'settled');
  });

  it('plays the fast path on a return within 30 s and the full one after', () => {
    expect(entranceModeFor('/a', 0)).toBe('full');
    expect(entranceModeFor('/b', 1000)).toBe('full');
    expect(entranceModeFor('/a', 2000)).toBe('fast');
    expect(entranceModeFor('/a', 2000 + FAST_PATH_WINDOW_MS + 1)).toBe('full');
  });

  it('plays the fast path after back / forward', () => {
    render(
      <PageEntrance routeKey="/one">
        <div data-testid="page" />
      </PageEntrance>,
    );
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(entranceModeFor('/two')).toBe('fast');
  });

  it('does not replay when only the children change (filters, refetch)', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <PageEntrance routeKey="/r">
        <div data-testid="page">1</div>
      </PageEntrance>,
    );
    act(() => vi.advanceTimersByTime(SETTLE_MS));
    rerender(
      <PageEntrance routeKey="/r">
        <div data-testid="page">2</div>
      </PageEntrance>,
    );
    expect(stage()).toHaveAttribute('data-entrance', 'settled');
  });

  it('marks steps with data attributes and stagger variables', () => {
    expect(entranceStep('toolbar')).toEqual({ 'data-entrance-step': 'toolbar' });
    expect(entranceStep('surface', { row: 2, col: 1 }).style).toEqual({
      '--entrance-row': 2,
      '--entrance-col': 1,
    });
  });

  it('keeps the timeline of section 14.4.2 in CSS and drops it with reduced motion', () => {
    expect(css).toMatch(/\[data-entrance-step='title'\]\s*\{[^}]*ui-enter-6 280ms/);
    expect(css).toMatch(/\[data-entrance-step='toolbar'\]\s*\{[^}]*ui-fade-in[^}]*60ms/);
    expect(css).toMatch(/\[data-entrance-step='primary'\]\s*\{[^}]*ui-enter-10[^}]*100ms/);
    expect(css).toMatch(/min\(var\(--entrance-row, 0\), 3\) \* 40ms/);
    expect(css).toMatch(/\[data-entrance='fast'\]\s*\{[^}]*--dur-fast-path/);
    expect(css.slice(css.indexOf('prefers-reduced-motion'))).toMatch(/animation: none !important/);
  });
});
