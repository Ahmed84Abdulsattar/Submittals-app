import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, ProjectList } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { RouteTransitionProvider } from '@/shared/layout/route-transition';
import { replaceUrl } from '@/shared/navigation';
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
    expect(screen.getByTestId('kpi-total').textContent).toBe('1,695 · Shop Drawings');
  });

  it('leads with Approved without any combined log split (D40), and shows the Excel saved time inside Overdue', async () => {
    renderPortfolio();
    await loaded();
    const hero = screen.getByTestId('kpi-hero');
    expect(hero.firstElementChild?.getAttribute('data-testid')).toBe('kpi-approved');
    expect(screen.getByTestId('kpi-approved-count').textContent).toBe('1,614 of 1,695');
    expect(screen.getByTestId('kpi-overdue-count').textContent).toBe('12 of 50 (Excel 19 Oct 2026 · 13:30)');
    expect(hero.textContent?.match(/Excel 19 Oct/g)).toHaveLength(1);
  });

  it('sizes the figures on the type scale, the lead 40 px and the rest 32 px, on a solid band, without rolling digits', async () => {
    renderPortfolio();
    await loaded();
    const hero = screen.getByTestId('kpi-hero');
    expect(hero.className.split(' ')).toEqual(expect.arrayContaining(['glass-kpi', 'rounded-card']));
    const size = (id: string) => screen.getByTestId(id).className.split(' ');
    expect(size('kpi-approved-value')).toContain('text-4xl');
    for (const id of ['kpi-overdue-value', 'kpi-late-vs-plan-value']) expect(size(id)).toContain('text-3xl');
    expect(hero.innerHTML).not.toMatch(/text-\[/);
    expect(hero.querySelector('.ui-fig-gen')).toBeNull();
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

  it('shows the status letters as plain text: nothing dims on hover, a figure still opens its rows', async () => {
    renderPortfolio();
    await loaded();
    expect(screen.queryByRole('button', { name: /highlight on this page/ })).toBeNull();
    const rejected = screen.getByTestId('kpi-revise-rejected');
    expect(rejected.dataset.lens).toBeUndefined();
    expect(within(rejected).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).not.toContain(
      'C D, highlight on this page',
    );
  });

  it('puts the status letters in the same place in every figure: beside the value from 1024 px, on the count line below', async () => {
    renderPortfolio();
    await loaded();
    const lead = screen.getByTestId('kpi-approved-letters');
    const other = screen.getByTestId('kpi-revise-rejected-letters');
    expect(lead.textContent).toBe('A B');
    expect(other.textContent).toBe('C D');
    // The same element in the same grid cell of its column, the lead figure included; once in the page.
    expect(lead.className).toBe(other.className);
    expect(lead.className.split(' ')).toEqual(expect.arrayContaining(['row-start-3', 'xl:row-start-2', 'col-start-2']));
    expect(lead.parentElement).toBe(screen.getByTestId('kpi-approved'));
    expect(other.parentElement).toBe(screen.getByTestId('kpi-revise-rejected'));
    // The value keeps the first track from 1024 px and the count line below it, in both.
    for (const letters of [lead, other]) {
      const column = letters.parentElement as HTMLElement;
      const value = within(column).getByTestId(`${column.dataset.testid}-value`).closest('[class*="row-start-2"]');
      const count = within(column).getByTestId(`${column.dataset.testid}-count`).closest('[class*="row-start-3"]');
      expect(value?.className).toContain('xl:col-end-2');
      expect(count?.className).toContain('col-end-2 ');
    }
    expect(within(lead).getByText('A').closest('[title], [aria-label]')).toBeTruthy();
  });

  it('heads the page with an All projects title block that carries no photo of its own', async () => {
    renderPortfolio();
    await loaded();
    const heading = screen.getByRole('heading', { level: 1, name: 'All projects' });
    const block = heading.closest('header') as HTMLElement;
    expect(block.querySelector('img')).toBeNull();
    expect(within(block).getByText('Active projects').nextElementSibling?.textContent).toBe('1');
    expect(within(block).getByText('Report month')).toBeTruthy();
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
    expect(parts).toEqual(['Status', 'By discipline and category', 'Trend']);
    const stand = screen.getByRole('region', { name: 'Status' });
    expect(within(stand).getByRole('table', { name: 'Projects' })).toBeTruthy();
    expect(within(stand).getByRole('heading', { name: 'Status split' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Trend' })).getByRole('heading', { name: 'Monthly progress' })).toBeTruthy();
  });

  it('gives the Projects table the whole width, so its last figures are not cut off beside the donut', async () => {
    renderPortfolio();
    await screen.findByRole('heading', { name: 'Rejection vs target' });
    const stand = screen.getByRole('region', { name: 'Status' });
    const cell = within(stand).getByRole('table', { name: 'Projects' }).closest('[class*="col-span"]');
    expect(cell?.className).toContain('xl:col-span-12');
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
    expect(within(table).getByText(/19 Oct 2026 · 16:15/)).toBeTruthy();
  });

  it('opens a project on the log in view', async () => {
    resetUrl('logType=AB');
    renderPortfolio();
    const table = await screen.findByRole('table', { name: 'Projects' });
    expect(within(table).getByRole('link', { name: 'Project i128' }).getAttribute('href')).toBe('/projects/i128?logType=AB');
    expect(screen.getByTestId('dashboard-log').textContent).toBe('As Built');
  });

  it('always asks the API for the one log in the URL, Shop Drawings by default (D40)', async () => {
    const getPortfolioKpis = vi.fn(() => Promise.resolve(portfolioKpis));
    renderPortfolio({ getPortfolioKpis });
    await loaded();
    expect(getPortfolioKpis).toHaveBeenCalledWith({ logType: 'SD' });
    act(() => replaceUrl('/?logType=MS'));
    await vi.waitFor(() => expect(getPortfolioKpis).toHaveBeenLastCalledWith({ logType: 'MS' }));
    expect(screen.queryByRole('button', { name: /^Remove filter Log/ })).toBeNull();
  });

  it('has no Project picker nor Log switch of its own: the scope bar holds them (ADR-0026)', async () => {
    renderPortfolio();
    await loaded();
    expect(screen.queryByRole('combobox', { name: 'Project' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Log' })).toBeNull();
  });

  it('is All projects only: a project named in the URL does not narrow its figures', async () => {
    resetUrl('project=p1&logType=MS');
    const getPortfolioKpis = vi.fn(() => Promise.resolve(portfolioKpis));
    renderPortfolio({ getPortfolioKpis });
    await loaded();
    expect(getPortfolioKpis).toHaveBeenCalledWith({ logType: 'MS' });
    expect(getPortfolioKpis).not.toHaveBeenCalledWith(expect.objectContaining({ projectIds: expect.anything() }));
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

  it('shows the page progress bar at once when a figure opens the register', async () => {
    renderScreen(<RouteTransitionProvider><DashboardPage /></RouteTransitionProvider>, {
      listPortfolioProjects: () => Promise.resolve(portfolioProjects),
      getPortfolioKpis: () => Promise.resolve(portfolioKpis),
    });
    await loaded();
    expect(screen.queryByRole('progressbar', { name: 'Loading the page' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Approved / }));
    expect(screen.getByRole('progressbar', { name: 'Loading the page' })).toBeTruthy();
    expect(currentPath()).toBe('/submittals');
  });
});
