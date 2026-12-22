import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useStableHandler } from './use-stable-handler';

it('keeps one identity across renders and always calls the newest function', () => {
  const first = vi.fn();
  const second = vi.fn();
  const { result, rerender } = renderHook(({ fn }) => useStableHandler(fn), { initialProps: { fn: first } });
  const handler = result.current;
  rerender({ fn: second });
  expect(result.current).toBe(handler);
  result.current('row-1');
  expect(second).toHaveBeenCalledWith('row-1');
  expect(first).not.toHaveBeenCalled();
});
