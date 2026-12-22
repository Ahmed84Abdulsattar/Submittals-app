import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ApiClient } from '@/shared/api';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { kpis } from '@/shared/project/test-utils';
import { logs, performance, profile, waiting } from './profile.fixture';
import { SubcontractorProfilePage, type RecordsSlot } from './profile-page';
import { chosenProject } from '@/shared/filters/test-pick-project';

vi.mock('next/navigation', () => navigationMock('/subcontractors/alfuttaim'));

beforeEach(() => resetUrl());
afterEach(cleanup);

function renderProfile(overrides: Partial<ApiClient> = {}) {
  const getSubcontractor = vi.fn(() => Promise.resolve(profile));
  const getPortfolioKpis = vi.fn(() => Promise.resolve(kpis));
  const getKpis = vi.fn(() => Promise.resolve(kpis));
  const getSubcontractorLogs = vi.fn(() => Promise.resolve(logs));
  const listPortfolioSubmittals = vi.fn(() => Promise.resolve({ items: [waiting], page: 1, pageSize: 5, total: 1, totalPages: 1 }));
  const renderRecords = vi.fn<RecordsSlot>((query, caption) => (
    <p data-testid="records" aria-label={caption}>
      {JSON.stringify(query)}
    </p>
  ));
  renderScreen(<SubcontractorProfilePage subcontractorKey="alfuttaim" renderRecords={renderRecords} />, {
    getSubcontractor,
    getPortfolioKpis,
    getKpis,
    getSubcontractorLogs,
    listPortfolioSubmittals,
    ...overrides,
  });
  return { getSubcontractor, getPortfolioKpis, getKpis, getSubcontractorLogs, listPortfolioSubmittals, renderRecords };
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
    expect(chosenProject()).toBe('p2');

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

  it('shows the trail Subcontractors > name, the list step keeping the log', async () => {
    resetUrl('logType=AB');
    renderProfile();
    await screen.findByRole('heading', { level: 1, name: 'Al Futtaim' });
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Subcontractors' }).getAttribute('href')).toBe('/subcontractors?logType=AB');
    expect(within(trail).getByText('Al Futtaim').getAttribute('aria-current')).toBe('page');
  });

  it('says when the subcontractor is in no log', async () => {
    const missing = () => Promise.reject(new ApiError(404, '/portfolio/subcontractors/alfuttaim'));
    renderProfile({ getSubcontractor: missing, getSubcontractorLogs: missing });
    expect(await screen.findByText('Subcontractor not found')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Subcontractors' }).getAttribute('href')).toBe('/subcontractors');
  });
});

describe('their three logs on one page (D40: never added together)', () => {
  it('shows each log with its own figures; an empty log says so and is not a button', async () => {
    const { getSubcontractorLogs } = renderProfile();
    const section = await screen.findByRole('region', { name: 'Logs' });
    expect(getSubcontractorLogs).toHaveBeenCalledWith('alfuttaim', {});
    const shop = within(section).getByRole('button', { name: /^Shop Drawings/ });
    expect(shop.getAttribute('aria-pressed')).toBe('true');
    expect(shop.textContent).toContain('95.2%');
    expect(shop.textContent).toContain('of 1,695 latest on 2 projects');
    expect(within(section).getByRole('button', { name: /^Materials/ }).textContent).toContain('First time 50.0%');
    expect(within(section).queryByRole('button', { name: /^As Built/ })).toBeNull();
    expect(within(section).getByText('No submittals in this log')).toBeTruthy();
  });

  it('a card shows its log on the rest of the page', async () => {
    resetUrl('from=2026-01-01');
    const { getSubcontractor } = renderProfile();
    fireEvent.click(await screen.findByRole('button', { name: /^Materials/ }));
    await waitFor(() => expect(getSubcontractor).toHaveBeenLastCalledWith('alfuttaim', { logType: 'MS', from: '2026-01-01' }));
    expect(currentSearch().get('logType')).toBe('MS');
  });

  it('keeps the page, the name and the cards when they have nothing in the log in view', async () => {
    resetUrl('logType=AB');
    renderProfile({ getSubcontractor: () => Promise.reject(new ApiError(404, '/portfolio/subcontractors/alfuttaim')) });
    expect(await screen.findByText('No As Built from this subcontractor')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Al Futtaim' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Shop Drawings/ })).toBeTruthy();
    expect(screen.queryByText('Subcontractor not found')).toBeNull();
  });
});

describe('how they perform', () => {
  const stat = (id: string) => screen.findByTestId(`performance-${id}`).then((el) => el.textContent);

  it('shows their place with its sample, first-time approval, the target and the rounds, next to the whole log', async () => {
    renderProfile();
    expect(await stat('place')).toContain('3 of 12Based on 30 submittalsApproval rate of the whole log: 55.0%');
    // Section titles are nouns.
    expect(screen.getByRole('heading', { name: 'Performance' })).toBeTruthy();
    expect(await stat('first-time')).toContain('60.0%12 of 20 answered at Rev 0Whole log: 48.0%');
    expect(await stat('rejection')).toContain('1.8%Below the 10% targetWhole log: 12.0%');
    expect(await stat('rounds')).toContain('1.4Average over 28 submittals sentWhole log: 1.6');
  });

  it('does not rank a small sample, and says what is missing instead of 0%', async () => {
    const small: typeof performance = {
      ...performance,
      firstTimeApproval: { count: 0, rate: null, reviewed: 0 },
      rejection: { rate: 0.5, target: null, met: null },
      reviewRounds: { submitted: 0, average: null },
      ranking: { rank: null, ranked: 12, sample: 2, minimum: 10 },
    };
    renderProfile({ getSubcontractor: () => Promise.resolve({ ...profile, performance: small }) });
    expect(await stat('place')).toContain('Not rankedOnly 2 submittals; a place needs at least 10');
    expect(await stat('first-time')).toContain('–No Rev 0 answered yet');
    expect(await stat('rejection')).toContain('Their projects have different targets');
    expect(await stat('rounds')).toContain('–Nothing sent yet');
  });

  it('asks for the figures of the chosen project alone, so the place is the one on that project', async () => {
    resetUrl('project=p2');
    const { getSubcontractor } = renderProfile();
    await waitFor(() => expect(getSubcontractor).toHaveBeenCalledWith('alfuttaim', { logType: 'SD', projectIds: ['p2'] }));
    expect(await screen.findByText('On Marina Heights, compared with every subcontractor in the same log.')).toBeTruthy();
  });
});

describe('what needs attention', () => {
  it('lists the longest overdue first; a row links to it in the register', async () => {
    const { listPortfolioSubmittals } = renderProfile();
    const list = await screen.findByRole('list', { name: 'Overdue' });
    expect(listPortfolioSubmittals).toHaveBeenCalledTimes(1);
    expect(listPortfolioSubmittals).toHaveBeenCalledWith({
      logType: 'SD', overdue: true, sort: { field: 'overdueDays', direction: 'desc' }, subcontractor: ['alfuttaim'], page: 1, pageSize: 5,
    });
    const link = within(list).getByRole('link', { name: /SD-ARC-009 Rev 1.*i125 · Lobby ceiling.*12 days overdue/ });
    const href = new URL(link.getAttribute('href') ?? '', 'http://app');
    expect(href.pathname).toBe('/submittals');
    expect(Object.fromEntries(href.searchParams)).toEqual({ project: 'p2', subcontractor: 'Al Futtaim', overdue: 'true', open: 's9' });
    const all = screen.getByRole('link', { name: 'See all overdue in the register' });
    expect(all.getAttribute('href')).toBe('/submittals?subcontractor=Al+Futtaim&overdue=true');
  });

  it('loads the under-review list when it is opened, and says when a list is empty', async () => {
    const { listPortfolioSubmittals } = renderProfile();
    fireEvent.click(await screen.findByRole('tab', { name: /^Under review/ }));
    expect(await screen.findByText('26 days with the consultant')).toBeTruthy();
    expect(listPortfolioSubmittals).toHaveBeenLastCalledWith(expect.objectContaining({ status: ['UR'] }));
    listPortfolioSubmittals.mockResolvedValueOnce({ items: [], page: 1, pageSize: 5, total: 0, totalPages: 1 });
    fireEvent.click(screen.getByRole('tab', { name: /^Late to submit/ }));
    expect(await screen.findByText('Nothing is late against the plan.')).toBeTruthy();
    expect(listPortfolioSubmittals).toHaveBeenLastCalledWith(expect.objectContaining({ lateVsPlan: true }));
  });
});

describe('where their submittals are', () => {
  it('draws only the disciplines they work in, and opens the register on a key figure over all projects', async () => {
    const bar = kpis.byDiscipline[0];
    if (!bar) throw new TypeError('fixture bar');
    const withEmpty = { ...kpis, byDiscipline: [bar, { ...bar, key: 'lan', label: 'Landscape', total: 0 }] };
    renderProfile({ getPortfolioKpis: () => Promise.resolve(withEmpty) });
    const chart = await screen.findByRole('list', { name: 'By discipline' });
    expect(within(chart).getAllByText(/Architectural/).length).toBeGreaterThan(0);
    expect(within(chart).queryByText(/Landscape/)).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /^Revise \/ rejected 1.8%/ }));
    expect(currentPath()).toBe('/submittals');
    expect(currentSearch().get('project')).toBeNull();
    expect(currentSearch().get('subcontractor')).toBe('Al Futtaim');
  });
});
