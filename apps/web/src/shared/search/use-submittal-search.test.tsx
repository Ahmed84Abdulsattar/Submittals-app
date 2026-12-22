import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { PortfolioSubmittalQuery, Submittal } from '@innovo/contracts';
import { afterEach, expect, it, vi } from 'vitest';
import { apiWrapper } from '../api/test-api';
import { useSubmittalSearch } from './use-submittal-search';

afterEach(cleanup);

const row = (id: string) => ({ id }) as unknown as Submittal;
const pageOf = (ids: string[]) => ({ items: ids.map(row), page: 1, pageSize: 6, total: ids.length, totalPages: 1 });
const sd: PortfolioSubmittalQuery = { q: 'door', logType: 'SD', page: 1, pageSize: 6 };
const ms: PortfolioSubmittalQuery = { q: 'door', logType: 'MS', page: 1, pageSize: 6 };

it('takes the matches of every log in turns, one request per log', async () => {
  const listPortfolioSubmittals = vi.fn((query: PortfolioSubmittalQuery) =>
    Promise.resolve(query.logType === 'SD' ? pageOf(['s1', 's2']) : pageOf(['m1'])),
  );
  const { result } = renderHook(() => useSubmittalSearch([sd, ms]), { wrapper: apiWrapper({ listPortfolioSubmittals }) });
  await waitFor(() => expect(result.current.items.map((s) => s.id)).toEqual(['s1', 'm1', 's2']));
  expect(listPortfolioSubmittals).toHaveBeenCalledTimes(2);
});

it('keeps the previous matches on show while the next search is on its way', async () => {
  let answer: (page: ReturnType<typeof pageOf>) => void = () => undefined;
  const listPortfolioSubmittals = vi.fn((query: PortfolioSubmittalQuery) =>
    query.q === 'door' ? Promise.resolve(pageOf(['s1'])) : new Promise<ReturnType<typeof pageOf>>((resolve) => (answer = resolve)),
  );
  const { result, rerender } = renderHook(({ q }) => useSubmittalSearch([{ ...sd, q }]), {
    wrapper: apiWrapper({ listPortfolioSubmittals }),
    initialProps: { q: 'door' },
  });
  await waitFor(() => expect(result.current.items).toHaveLength(1));
  rerender({ q: 'doors' });
  await waitFor(() => expect(result.current.fetching).toBe(true));
  expect(result.current.items.map((s) => s.id)).toEqual(['s1']);
  answer(pageOf(['s9']));
  await waitFor(() => expect(result.current.items.map((s) => s.id)).toEqual(['s9']));
});

it('asks nothing while it is not enabled (the palette is closed)', async () => {
  const listPortfolioSubmittals = vi.fn(() => Promise.resolve(pageOf([])));
  renderHook(() => useSubmittalSearch([sd], false), { wrapper: apiWrapper({ listPortfolioSubmittals }) });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(listPortfolioSubmittals).not.toHaveBeenCalled();
});
