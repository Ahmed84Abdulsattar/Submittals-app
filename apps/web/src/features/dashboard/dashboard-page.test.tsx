import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, ProjectList, SourceFileRef } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { emptyKpis, kpis, project, projectMethods, summaryOf } from '@/shared/project/test-utils';
import { DashboardPage } from './dashboard-page';
import { ProjectDashboardPage } from './project-dashboard-page';

vi.mock('next/navigation', () => navigationMock('/'));

/** jsdom has no layout engine: the v2 charts measure their card with a ResizeObserver (see packages/ui test setup). */
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => vi.stubGlobal('ResizeObserver', ResizeObserverStub));
beforeEach(() => resetUrl());
afterEach(cleanup);

const portfolioKpis: KpiSummary = {
  ...kpis,
  fileLastSavedAt: '2026-10-19T09:30:00.000Z',
  byProject: [{ projectId: 'p1', code: 'i128', name: 'Project i128', tiles: kpis.tiles }],
};

const msFile: SourceFileRef = {
  id: 'f1',
  projectId: 'p1',
  logType: 'MS',
  source: 'UNIFIED',
  origin: 'UPLOAD',
  sharepointItemId: null,
  eTag: null,
  path: 'i128-ms.xlsx',
  fileName: 'i128-ms.xlsx',
  lastModified: '2026-10-19T09:00:00.000Z',
  templateVersion: null,
  profileId: null,
  status: 'ACTIVE',
  lastSyncRunId: null,
};

const portfolioProjects: ProjectList = {
  items: [{ ...summaryOf(project), lastSyncedAt: '2026-10-19T12:15:00.000Z' }],
};

function renderPortfolio(overrides: Parameters<typeof renderScreen>[1] = {}) {
  return renderScreen(<DashboardPage />, {
    listPortfolioProjects: () => Promise.resolve(portfolioProjects),
    getPortfolioKpis: () => Promise.resolve(portfolioKpis),
    ...overrides,
  });
}

/** A figure's DOM text: exactly one copy of the API's rate, formatted (the Figure keeps it so while it rolls). */
const spoken = (testId: string) => screen.getByTestId(testId).textContent;

/** The ledger first shows a loading state; the figures are in once the approved count appears. */
const loaded = () => screen.findByTestId('kpi-approved-count');

describe('Portfolio dashboard', () => {
  it('shows percentages first with the counts as secondary text, and Total as the subtitle base', async () => {
    renderPortfolio();
    await loaded();
    const approved = screen.getByTestId('kpi-approved');
    // The figure's accessible text is the API's rate from the start; the animated digits are hidden from assistive tech.
    expect(spoken('kpi-approved-value')).toBe('95.2%');
    expect(within(approved).getByTestId('kpi-approved-count').textContent).toMatch(/^1,614 of 1,695/);
    expect(spoken('kpi-overdue-value')).toBe('24.0%');
    expect(spoken('kpi-late-vs-plan-value')).toBe('–');
    expect(screen.getByTestId('kpi-total-value').textContent).toBe('1,695');
    expect(screen.getByTestId('kpi-total').textContent).toBe('Shop Drawings · 1,695 latest submittals · Times in UTC');
  });

  it('leads with Approved without any combined log split (D40), and shows the Excel saved time inside Overdue', async () => {
    renderPortfolio();
    await loaded();
    const hero = screen.getByTestId('kpi-hero');
    expect(hero.firstElementChild?.getAttribute('data-testid')).toBe('kpi-approved');
    expect(screen.getByTestId('kpi-approved-count').textContent).toBe('1,614 of 1,695');
    expect(screen.getByTestId('kpi-overdue-count').textContent).toBe('12 of 50 · Excel 19 Oct 09:30');
    expect(hero.textContent?.match(/Excel 19 Oct/g)).toHaveLength(1);
  });

  it('explains how each figure is counted in a popover', async () => {
    renderPortfolio();
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'How is Late vs plan counted?' }));
    const help = screen.getByRole('dialog', { name: 'How is this counted?' });
    expect(help.textContent).toMatch(/Planned Submission Date has passed/);
    // The portfolio has no single register, so the popover offers no register link.
    expect(within(help).queryByRole('button', { name: 'Open these in the register' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'How is this counted?' })).toBeNull();
  });

  it('lights the status lens on hover and pins it as a toolbar chip on click; Esc releases it', async () => {
    renderPortfolio();
    await loaded();
    const lens = screen.getByRole('button', { name: 'C D, highlight on this page' });
    fireEvent.pointerEnter(lens);
    expect(screen.getByTestId('kpi-revise-rejected').dataset.lens).toBe('in');
    expect(screen.getByTestId('kpi-approved').dataset.lens).toBe('out');
    fireEvent.pointerLeave(lens);
    expect(screen.getByTestId('kpi-approved').dataset.lens).toBeUndefined();
    fireEvent.click(lens);
    expect(lens.getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByRole('button', { name: 'Remove filter Status: C · D' })).toBeTruthy();
    expect(screen.getByTestId('kpi-approved').dataset.lens).toBe('out');
    fireEvent.keyDown(document, { key: 'Escape' });
    await vi.waitFor(() => expect(screen.getByTestId('kpi-approved').dataset.lens).toBeUndefined());
  });

  it('draws the charts on the v4 grid with the target named on its line, not in a legend', async () => {
    renderPortfolio();
    await loaded();
    expect(await screen.findByRole('heading', { name: 'Rejection vs target' })).toBeTruthy();
    expect(screen.getByText(/C \+ D over all latest revisions, against the 10% target/)).toBeTruthy();
    expect(screen.queryByText('Share of submittals by review status.')).toBeNull();
  });

  it('names the three parts of the page in the order people ask, each with its cards', async () => {
    renderPortfolio();
    await screen.findByRole('heading', { name: 'Rejection vs target' });
    const parts = within(screen.getByTestId('dashboard-charts')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(parts).toEqual(['Where we stand', 'By discipline and category', 'Over time']);
    const stand = screen.getByRole('region', { name: 'Where we stand' });
    expect(within(stand).getByRole('table', { name: 'Projects' })).toBeTruthy();
    expect(within(stand).getByRole('heading', { name: 'Status split' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Over time' })).getByRole('heading', { name: 'Monthly progress' })).toBeTruthy();
  });

  it('gives the Projects table the whole width, so its last figures are not cut off beside the donut', async () => {
    renderPortfolio();
    await screen.findByRole('heading', { name: 'Rejection vs target' });
    const stand = screen.getByRole('region', { name: 'Where we stand' });
    const cell = within(stand).getByRole('table', { name: 'Projects' }).closest('[class*="col-span"]');
    expect(cell?.className).toContain('xl:col-span-12');
    const review = screen.queryByRole('heading', { name: 'Consultant review time' })?.closest('[class*="col-span"]');
    if (review) expect(review.className).toContain('xl:col-span-6');
  });

  it('draws the portfolio status split with letters, not project colours', async () => {
    renderPortfolio();
    await loaded();
    const chart = await screen.findByRole('group', { name: 'Status split' });
    expect(within(chart).getAllByLabelText(/^(B, Approved as Noted|C, Revise and Resubmit|UR, Under Review)/).length).toBeGreaterThan(0);
    expect(within(chart).queryByText(/Approved as Noted · /)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'By log' })).toBeNull();
  });

  it('lists one row per project with a link to its dashboard and the last sync time', async () => {
    renderPortfolio();
    const table = await screen.findByRole('table', { name: 'Projects' });
    const link = within(table).getByRole('link', { name: 'Project i128' });
    expect(link.getAttribute('href')).toBe('/projects/i128');
    expect(within(table).getByText(/19 Oct 2026, 12:15/)).toBeTruthy();
  });

  it('opens a project on the log in view', async () => {
    resetUrl('logType=AB');
    renderPortfolio();
    const table = await screen.findByRole('table', { name: 'Projects' });
    expect(within(table).getByRole('link', { name: 'Project i128' }).getAttribute('href')).toBe('/projects/i128?logType=AB');
    expect(screen.getByTestId('dashboard-log').textContent).toBe('As Built');
  });

  it('always asks the API for one log, Shop Drawings by default, and keeps the switch in the URL (D40)', async () => {
    const getPortfolioKpis = vi.fn(() => Promise.resolve(portfolioKpis));
    renderPortfolio({ getPortfolioKpis });
    await loaded();
    expect(getPortfolioKpis).toHaveBeenCalledWith({ logType: 'SD' });
    expect(screen.queryByRole('radio', { name: 'Both logs' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Materials' }));
    await vi.waitFor(() => expect(getPortfolioKpis).toHaveBeenLastCalledWith({ logType: 'MS' }));
    expect(currentSearch().get('logType')).toBe('MS');
    fireEvent.click(screen.getByRole('radio', { name: 'As Built' }));
    await vi.waitFor(() => expect(getPortfolioKpis).toHaveBeenLastCalledWith({ logType: 'AB' }));
    expect(screen.queryByRole('button', { name: /^Remove filter Log/ })).toBeNull();
  });

  it('hides the Location 2 filter for the Material log, which has no locations', async () => {
    resetUrl('logType=MS');
    renderPortfolio();
    await loaded();
    expect(screen.queryByLabelText('Location 2 (building / block)')).toBeNull();
  });

  it('shows a loading state, then an error with a retry', async () => {
    renderPortfolio({ getPortfolioKpis: () => new Promise<KpiSummary>(() => undefined) });
    expect(await screen.findByRole('status', { name: 'Loading' })).toBeTruthy();
    cleanup();
    renderPortfolio({ getPortfolioKpis: () => Promise.reject(new Error('boom')) });
    expect(await screen.findByText('We could not load this screen', undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('asks to import when there is nothing, and to change the filters when a filter hides everything', async () => {
    renderPortfolio({ getPortfolioKpis: () => Promise.resolve(emptyKpis) });
    expect(await screen.findByText('No data yet')).toBeTruthy();
    cleanup();
    resetUrl('discipline=ARC');
    renderPortfolio({ getPortfolioKpis: () => Promise.resolve(emptyKpis) });
    expect(await screen.findByText('No submittals match these filters')).toBeTruthy();
  });
});

describe('Project dashboard', () => {
  it('shows the project named in the route with its KPIs', async () => {
    const getKpis = vi.fn(() => Promise.resolve(kpis));
    renderScreen(<ProjectDashboardPage projectCode="I128" />, { getKpis });
    expect(await screen.findByRole('heading', { name: 'Project i128' })).toBeTruthy();
    await loaded();
    expect(getKpis).toHaveBeenCalledWith('p1', { logType: 'SD' });
  });

  it('keeps the facts strip under the banner: total, review days, rejection target and the Excel saved time of the log', async () => {
    resetUrl('logType=MS');
    const withFiles = { ...project, sourceFiles: { ...project.sourceFiles, MS: msFile } };
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([withFiles]), getKpis: () => Promise.resolve(kpis) });
    await loaded();
    expect(await screen.findByText('Rev 0 14 · Resub 7')).toBeTruthy();
    const facts = screen.getByRole('region', { name: 'Project facts' });
    expect(within(facts).getByText('10%')).toBeTruthy();
    expect(within(facts).getByText('19 Oct 09:00')).toBeTruthy();
    expect(within(facts).getByText('Excel saved · UTC')).toBeTruthy();
    expect(screen.getByTestId('kpi-total-value').textContent).toBe('1,695');
    expect(screen.getByTestId('dashboard-log').textContent).toBe('Materials');
  });

  it('says "No file yet" for a project without a file, on every log', async () => {
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { getKpis: () => Promise.resolve(kpis) });
    await loaded();
    expect(await screen.findByText('No file yet')).toBeTruthy();
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Shop Drawings', 'Materials', 'As Built']);
  });

  it('opens a Materials-only project on Materials, shown as its one log (no switch)', async () => {
    const withFiles = { ...project, sourceFiles: { ...project.sourceFiles, MS: msFile } };
    const getKpis = vi.fn(() => Promise.resolve(kpis));
    renderScreen(<ProjectDashboardPage projectCode="i128" />, { ...projectMethods([withFiles]), getKpis });
    await loaded();
    await waitFor(() => expect(currentSearch().get('logType')).toBe('MS'));
    expect(getKpis).toHaveBeenLastCalledWith('p1', { logType: 'MS' });
    expect(await screen.findByText('19 Oct 09:00')).toBeTruthy();
    // One log: no switch, the log is stated as text (D53).
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByRole('group', { name: 'Log' }).textContent).toContain('Materials');
  });

  it('opens the register for the project on what a figure counts, keeping the dashboard filters', async () => {
    resetUrl('logType=MS');
    renderScreen(<ProjectDashboardPage projectCode="I128" />, { getKpis: () => Promise.resolve(kpis) });
    await loaded();
    const approved = within(screen.getByTestId('kpi-approved')).getByRole('button', { name: /^Approved/ });
    expect(approved.getAttribute('aria-label')).toBe('Approved 95.2%');
    fireEvent.click(approved);
    expect(currentPath()).toBe('/submittals');
    expect(currentSearch().get('project')).toBe('p1');
    expect(currentSearch().get('status')).toBe('A,B');
    expect(currentSearch().get('logType')).toBe('MS');
    fireEvent.click(within(screen.getByTestId('kpi-overdue')).getByRole('button', { name: /^Overdue/ }));
    expect(currentSearch().get('overdue')).toBe('true');
  });

  it('offers the register from the "How is this counted?" popover', async () => {
    renderScreen(<ProjectDashboardPage projectCode="I128" />, { getKpis: () => Promise.resolve(kpis) });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'How is Revise / rejected counted?' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open these in the register' }));
    expect(currentSearch().get('status')).toBe('C,D');
  });

  it('says so when the project does not exist', async () => {
    renderScreen(<ProjectDashboardPage projectCode="zzz" />, {});
    expect(await screen.findByText('Project not found')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to the portfolio' }).getAttribute('href')).toBe('/');
  });
});
