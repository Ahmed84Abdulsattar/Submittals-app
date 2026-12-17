import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PortfolioUpdates } from '@innovo/contracts';
import { navigationMock } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { RecentUpdates } from './recent-updates';

vi.mock('next/navigation', () => navigationMock('/'));
afterEach(cleanup);

const NONE = { APPROVED: 0, REJECTED: 0, SUBMITTED: 0, NEWLY_OVERDUE: 0, NEW: 0, PLAN_MOVED: 0, OTHER: 0, REMOVED: 0 };

function show(groups: Partial<typeof NONE>, listed: number, ready = true) {
  const counts = { listed, groups: { ...NONE, ...groups } };
  const line = { projectId: 'p1', code: 'i128', name: 'Tower', ...counts };
  const answer: PortfolioUpdates = { logType: 'SD', period: 'WEEK', total: counts, projects: [line, { ...line, projectId: 'p2', listed: 0 }] };
  const getPortfolioUpdates = vi.fn(() => Promise.resolve(answer));
  renderScreen(<RecentUpdates logType="SD" ready={ready} />, { getPortfolioUpdates });
  return getPortfolioUpdates;
}

describe('RecentUpdates', () => {
  it('says in one line what changed in the last 7 days, with the way to the list', async () => {
    show({ APPROVED: 12, SUBMITTED: 9, NEWLY_OVERDUE: 3, NEW: 1 }, 25);
    expect((await screen.findByTestId('recent-updates')).textContent).toContain('Last 7 days: 12 approved, 9 sent, 3 became overdue, in 1 project.');
    expect(screen.getByRole('link', { name: 'See the updates' }).getAttribute('href')).toBe('/updates?logType=SD');
  });

  it('counts the changes when none of them is an answer, a submission or a delay', async () => {
    show({ OTHER: 4 }, 4);
    expect((await screen.findByTestId('recent-updates')).textContent).toContain('Last 7 days: 4 changes, in 1 project.');
  });

  it('shows nothing when nothing changed, and waits for the figures of the page', async () => {
    const asked = show({}, 0);
    await waitFor(() => expect(asked).toHaveBeenCalledWith({ logType: 'SD', period: 'WEEK' }));
    expect(screen.queryByTestId('recent-updates')).toBeNull();
    cleanup();
    expect(show({}, 0, false)).not.toHaveBeenCalled();
  });
});
