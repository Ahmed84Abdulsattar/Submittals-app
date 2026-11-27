import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SealedPassword } from './sealed-password';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const hiddenCount = () => screen.getByTestId('temporary-password').querySelectorAll('.text-transparent').length;

describe('SealedPassword', () => {
  it('shows the password at once with reduced motion (no matchMedia in tests)', () => {
    render(<SealedPassword password="Xk7mQ2pLw9RtVb4N" />);
    expect(screen.getByTestId('temporary-password').textContent).toBe('Xk7mQ2pLw9RtVb4N');
    expect(hiddenCount()).toBe(0);
  });

  it('resolves glyphs left to right within 400 ms, the DOM text always being the password', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    render(<SealedPassword password="Xk7mQ2pLw9RtVb4N" />);
    expect(screen.getByTestId('temporary-password').textContent).toBe('Xk7mQ2pLw9RtVb4N');
    expect(hiddenCount()).toBe(16);
    for (let i = 0; i < 16; i += 1) act(() => vi.advanceTimersByTime(24));
    expect(hiddenCount()).toBe(0);
  });
});
