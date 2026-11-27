import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hrefOf, pushUrl, replaceUrl, useKept } from './index';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('URL view state (D55)', () => {
  it('writes the URL with the History API, with no state of its own so Next keeps its history entry', () => {
    const replace = vi.spyOn(window.history, 'replaceState');
    const push = vi.spyOn(window.history, 'pushState');
    replaceUrl('/submittals?project=p2');
    pushUrl('/projects/i125');
    expect(replace).toHaveBeenCalledWith(null, '', '/submittals?project=p2');
    expect(push).toHaveBeenCalledWith(null, '', '/projects/i125');
    expect(window.location.pathname).toBe('/projects/i125');
  });

  it('leaves out an empty query', () => {
    expect(hrefOf('/progress', new URLSearchParams())).toBe('/progress');
    expect(hrefOf('/progress', 'project=p1')).toBe('/progress?project=p1');
  });
});

describe('useKept (D55)', () => {
  it('keeps the last answer while the next one loads, and marks it stale', () => {
    const { result, rerender } = renderHook(({ value }: { value: string | undefined }) => useKept(value, [value]), {
      initialProps: { value: undefined as string | undefined },
    });
    expect(result.current).toEqual({ value: undefined, stale: false });
    rerender({ value: 'Tower Residences' });
    expect(result.current).toEqual({ value: 'Tower Residences', stale: false });
    rerender({ value: undefined });
    expect(result.current).toEqual({ value: 'Tower Residences', stale: true });
    act(() => rerender({ value: 'Marina Heights' }));
    expect(result.current).toEqual({ value: 'Marina Heights', stale: false });
    rerender({ value: undefined });
    expect(result.current).toEqual({ value: 'Marina Heights', stale: true });
  });
});
