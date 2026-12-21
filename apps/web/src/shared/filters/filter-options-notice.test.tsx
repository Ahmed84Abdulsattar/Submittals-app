import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogType } from '@innovo/contracts';
import { ApiError } from '../api';
import { FilterOptionsNotice } from './filter-options-notice';
import { filterOptions, renderScreen } from './test-utils';
import { useFilterOptions } from './use-filter-options';

const busy = () =>
  new ApiError(503, '/filter-options', { type: 'about:blank', title: 'Service busy', status: 503, code: 'SERVICE_BUSY', detail: 'Retry in 5 s' });

/** The lists of one project (or of all, several given) and the notice, as the filter bar shows them. */
function Probe({ ids, logType = 'SD' }: { ids: readonly string[]; logType?: LogType }) {
  const options = useFilterOptions(ids, logType);
  return (
    <>
      <p>{options ? `Categories: ${options.categories.join(', ')}` : 'No lists'}</p>
      <FilterOptionsNotice />
    </>
  );
}

/** TanStack waits 2, 4 and 8 s between tries. */
const waitRetries = () => act(() => vi.advanceTimersByTimeAsync(15_000));

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('filter lists that are busy or fail', () => {
  it('retries a SERVICE_BUSY answer on its own and shows no note when a retry succeeds', async () => {
    const getFilterOptions = vi.fn().mockRejectedValueOnce(busy()).mockRejectedValueOnce(busy()).mockResolvedValue(filterOptions);
    renderScreen(<Probe ids={['p1']} />, { getFilterOptions });
    await waitRetries();
    expect(await screen.findByText('Categories: Doors')).toBeTruthy();
    expect(getFilterOptions).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('says the lists are being prepared when the server stays busy, and Retry loads them', async () => {
    const getPortfolioFilterOptions = vi.fn().mockRejectedValue(busy());
    renderScreen(<Probe ids={['p1', 'p2']} />, { getPortfolioFilterOptions });
    await waitRetries();
    const note = screen.getByRole('status');
    expect(note.textContent).toContain('Filter lists are being prepared. Try again in a few seconds.');
    expect(getPortfolioFilterOptions).toHaveBeenCalledTimes(4);

    getPortfolioFilterOptions.mockResolvedValue(filterOptions);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Categories: Doors')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('keeps the single retry for other failures and then says the lists could not be loaded', async () => {
    const getFilterOptions = vi.fn().mockRejectedValue(new ApiError(500, '/filter-options'));
    renderScreen(<Probe ids={['p1']} />, { getFilterOptions });
    await waitRetries();
    expect(screen.getByRole('status').textContent).toContain('Filter lists could not be loaded.');
    expect(getFilterOptions).toHaveBeenCalledTimes(2);
  });
});
