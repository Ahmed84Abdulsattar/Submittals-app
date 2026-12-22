import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AuraBackdrop } from './aura-backdrop';

afterEach(cleanup);

describe('page backdrop', () => {
  it('is still: it marks nothing on the page, whatever the screen, and keeps no speed note on the device', () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    render(<AuraBackdrop />);
    const root = document.documentElement;
    expect(root.hasAttribute('data-aura-paused')).toBe(false);
    expect(root.hasAttribute('data-perf')).toBe(false);
    expect(window.localStorage.getItem('innovo.perf')).toBeNull();
  });
});
