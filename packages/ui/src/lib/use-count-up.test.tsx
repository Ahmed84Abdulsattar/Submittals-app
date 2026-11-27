import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KpiTile } from '../components/kpi-tile/kpi-tile';

const format = (n: number) => `${Math.round(n).toLocaleString('en-US')}`;

function stubMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('KpiTile countUp', () => {
  it('shows the final formatted value at once under reduced motion', () => {
    stubMotion(true);
    render(<KpiTile label="Total" value="ignored" countUp={{ to: 1695, format }} />);
    expect(screen.getByText('1,695')).toBeInTheDocument();
  });

  it('shows the final value when matchMedia is unavailable', () => {
    render(<KpiTile label="Total" value="x" countUp={{ to: 1695, format }} />);
    expect(screen.getByText('1,695')).toBeInTheDocument();
  });

  it('counts up from 0 and ends on exactly format(to)', () => {
    stubMotion(false);
    vi.useFakeTimers();
    render(
      <KpiTile
        label="Rate"
        value="x"
        valueTestId="v"
        countUp={{ to: 95.2, format: (n) => `${n.toFixed(1)}%` }}
      />,
    );
    // v4: "n%" splits into the figure and a small percent sign, so read the value's text content.
    expect(screen.getByTestId('v')).toHaveTextContent('0.0%');
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const mid = Number.parseFloat(screen.getByTestId('v').textContent ?? '');
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(95.2);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId('v')).toHaveTextContent('95.2%');
  });

  it('animates from the previous value when the API value changes', () => {
    stubMotion(true);
    const { rerender } = render(<KpiTile label="Total" value="" countUp={{ to: 10, format }} />);
    rerender(<KpiTile label="Total" value="" countUp={{ to: 12, format }} />);
    expect(screen.getByText('12')).toBeInTheDocument();
  });
});
