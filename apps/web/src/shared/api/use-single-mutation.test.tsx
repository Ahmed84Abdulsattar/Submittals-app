import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSingleMutation } from './use-single-mutation';

afterEach(cleanup);

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe('useSingleMutation', () => {
  it('sends one request for two submits in the same moment, and tells the caller once', async () => {
    const send = vi.fn((title: string) => Promise.resolve(title));
    const onSuccess = vi.fn();
    const { result } = renderHook(() => useSingleMutation({ mutationFn: send }), { wrapper });
    act(() => {
      result.current.mutate('Lesson', { onSuccess });
      result.current.mutate('Lesson', { onSuccess });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(send).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
    act(() => result.current.mutate('Another one'));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  });

  it('lets a failed save be tried again', async () => {
    const send = vi.fn<() => Promise<string>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('saved');
    const { result } = renderHook(() => useSingleMutation({ mutationFn: send }), { wrapper });
    act(() => {
      result.current.mutate();
      result.current.mutate();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(send).toHaveBeenCalledTimes(1);
    act(() => result.current.mutate());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('gives both callers of mutateAsync the answer of the one request', async () => {
    const send = vi.fn(() => Promise.resolve('id-1'));
    const { result } = renderHook(() => useSingleMutation({ mutationFn: send }), { wrapper });
    const answers = await act(() => Promise.all([result.current.mutateAsync(), result.current.mutateAsync()]));
    expect(answers).toEqual(['id-1', 'id-1']);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
