import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubcontractorKpis, SubcontractorProfile } from '@innovo/contracts';
import { ApiError, type ApiClient } from '@/shared/api';
import { currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { kpis } from '@/shared/project/test-utils';
import { SubcontractorProfilePage, type RecordsSlot } from './profile-page';

vi.mock('next/navigation', () => navigationMock('/subcontractors/alfuttaim'));

beforeEach(() => resetUrl());
afterEach(cleanup);

const figures = (total: number, approvalRate: number | null): SubcontractorKpis => ({
  key: 'alfuttaim',
  name: 'Al Futtaim',
  total,
  approved: 2,
  underReview: 1,
  reviseOrRejected: 3,
  overdue: 0,
  approvalRate,
});

const progressOf = (submitted: number) => ({
  ...kpis.monthlyProgress,
  months: kpis.monthlyProgress.months.map((m) => ({ ...m, submitted })),
});

const profile: SubcontractorProfile = {
  key: 'alfuttaim',
  name: 'Al Futtaim',
  aliases: ['Al Futtaim', 'AL-FUTTAIM L.L.C.'],
  logType: 'SD',
  tiles: kpis.tiles,
  totals: figures(30, 0.4),
  projects: [
    { projectId: 'p1', code: 'i128', name: 'Tower Residences', kpis: figures(20, 0.35), tiles: kpis.tiles },
    { projectId: 'p2', code: 'i125', name: 'Marina Heights', kpis: figures(10, 0.5), tiles: kpis.tiles },
  ],
  monthlyProgress: progressOf(5),
  progressByProject: [
    { projectId: 'p1', monthlyProgress: progressOf(3) },
    { projectId: 'p2', monthlyProgress: progressOf(2) },
  ],
};

function renderProfile(overrides: Partial<ApiClient> = {}) {
  const getSubcontractor = vi.fn(() => Promise.resolve(profile));
  const getPortfolioKpis = vi.fn(() => Promise.resolve(kpis));
  const getKpis = vi.fn(() => Promise.resolve(kpis));
  const renderRecords = vi.fn<RecordsSlot>((query, caption) => (
    <p data-testid="records" aria-label={caption}>
      {JSON.stringify(query)}
    </p>
  ));
  renderScreen(<SubcontractorProfilePage subcontractorKey="alfuttaim" renderRecords={renderRecords} />, {
    getSubcontractor,
    getPortfolioKpis,
    getKpis,
    ...overrides,
  });
  return { getSubcontractor, getPortfolioKpis, getKpis, renderRecords };
}

const recordsQuery = () => JSON.parse(screen.getByTestId('records').textContent ?? '{}') as Record<string, unknown>;

describe('Subcontractor page (D42)', () => {
  it('shows the name, the other spellings and their figures across every project, for one log', async () => {
    const { getSubcontractor, getPortfolioKpis } = renderProfile();
    expect(await screen.findByRole('heading', { level: 1, name: 'Al Futtaim' })).toBeTruthy();
    expect(screen.getByText('AL-FUTTAIM L.L.C.')).toBeTruthy();
    expect(getSubcontractor).toHaveBeenCalledWith('alfuttaim', { logType: 'SD' });
    await waitFor(() => expect(getPortfolioKpis).toHaveBeenCalledWith({ logType: 'SD', subcontractor: ['alfuttaim'] }));
    expect(await screen.findByTestId('kpi-approved-value')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Their figures per project' });
    expect(within(table).getByText('Tower Residences').closest('tr')?.textContent).toContain('35.0%');
    expect(screen.getByText('Monthly progress · All projects')).toBeTruthy();
    expect(recordsQuery()).toEqual({ logType: 'SD', subcontractor: ['alfuttaim'] });
  });

  it('focuses on a project from its row: their KPIs, history and records on that project', async () => {
    const { getKpis } = renderProfile();
    const table = await screen.findByRole('table', { name: 'Their figures per project' });
    fireEvent.click(within(table).getByText('Marina Heights'));
    await waitFor(() => expect(currentSearch().get('project')).toBe('p2'));
    await waitFor(() => expect(getKpis).toHaveBeenCalledWith('p2', { logType: 'SD', subcontractor: ['alfuttaim'] }));
    expect(screen.getByText('Monthly progress · On Marina Heights')).toBeTruthy();
    expect(recordsQuery()).toEqual({ logType: 'SD', subcontractor: ['alfuttaim'], projectIds: ['p2'] });
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('p2');

    fireEvent.click(within(table).getByText('Marina Heights'));
    await waitFor(() => expect(currentSearch().get('project')).toBeNull());
  });

  it('switches the log with the Log control (one log at a time, D40)', async () => {
    const { getSubcontractor } = renderProfile();
    await screen.findByRole('heading', { level: 1, name: 'Al Futtaim' });
    fireEvent.click(screen.getByRole('radio', { name: 'Materials' }));
    await waitFor(() => expect(getSubcontractor).toHaveBeenLastCalledWith('alfuttaim', { logType: 'MS' }));
    expect(currentSearch().get('logType')).toBe('MS');
    expect(screen.queryByRole('radio', { name: 'Both logs' })).toBeNull();
  });

  it('says when the subcontractor has no submittal in this log', async () => {
    renderProfile({ getSubcontractor: () => Promise.reject(new ApiError(404, '/portfolio/subcontractors/alfuttaim')) });
    expect(await screen.findByText('Subcontractor not found')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Subcontractors' }).getAttribute('href')).toBe('/subcontractors');
  });
});
