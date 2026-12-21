import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, ProjectList } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { emptyKpis, kpis, project, summaryOf } from '@/shared/project/test-utils';
import { DashboardPage } from './dashboard-page';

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
    expect(screen.getByTestId('kpi-overdue-count').textContent).toBe('12 of 50 (Excel 19 Oct 2026 · 09:30)');
    expect(hero.textContent?.match(/Excel 19 Oct/g)).toHaveLength(1);
  });

  it('explains how each figure is counted in a popover', async () => {
    renderPortfolio();
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'How is Late vs plan counted?' }));
    const help = screen.getByRole('dialog', { name: 'How is this counted?' });
    expect(help.textContent).toMatch(/Planned Submission Date has passed/);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'How is this counted?' })).toBeNull();
  });

  it('opens a figure in the register of every project', async () => {
    resetUrl('logType=MS');
    renderPortfolio();
    await loaded();
    fireEvent.click(within(screen.getByTestId('kpi-overdue')).getByRole('button', { name: /^Overdue/ }));
    expect(currentPath()).toBe('/submittals');
    expect(currentSearch().get('project')).toBeNull();
    expect(currentSearch().get('logType')).toBe('MS');
    expect(currentSearch().get('overdue')).toBe('true');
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
    expect(within(table).getByText(/19 Oct 2026 · 12:15/)).toBeTruthy();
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
