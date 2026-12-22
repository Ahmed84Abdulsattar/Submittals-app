import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, SubcontractorDirectoryEntry, SubcontractorKpis } from '@innovo/contracts';
import type { ApiClient } from '@/shared/api';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { emptyKpis, kpis } from '@/shared/project/test-utils';
import { withScopeBar } from '@/shared/layout/test-scope';
import { SubcontractorsPage } from './subcontractors-page';
import { pickProject, chosenProject } from '@/shared/filters/test-pick-project';

vi.mock('next/navigation', () => navigationMock('/subcontractors'));

beforeEach(() => {
  resetUrl();
  window.sessionStorage.clear();
});
afterEach(cleanup);

function sub(key: string, name: string, total: number, approvalRate: number | null, reviseOrRejected = 1): SubcontractorKpis {
  return { key, name, total, approved: 1, underReview: 1, reviseOrRejected, overdue: 0, approvalRate };
}

const entry = (s: SubcontractorKpis, projectCount = 2): SubcontractorDirectoryEntry => ({ ...s, aliases: [s.name], projectCount });

/** Names in table order (the second cell of each body row; the first is the rank). */
function names(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]?.textContent ?? '');
}


/** One project chosen (`project=p1`): the project's KPI summary carries the rows. */
function renderProject(getKpis: () => Promise<KpiSummary>, extra: Partial<ApiClient> = {}) {
  const params = currentSearch();
  params.set('project', 'p1');
  resetUrl(params.toString());
  return renderScreen(withScopeBar(<SubcontractorsPage />), { getKpis, ...extra });
}

const withSubs = (subcontractors: SubcontractorKpis[]) => () => Promise.resolve({ ...kpis, subcontractors });

/** No project chosen: the portfolio KPIs and the directory across projects. */
function renderPortfolio(items: SubcontractorDirectoryEntry[], extra: Partial<ApiClient> = {}) {
  const listSubcontractors = vi.fn(() => Promise.resolve({ items }));
  const getPortfolioKpis = vi.fn(() => Promise.resolve(kpis));
  renderScreen(withScopeBar(<SubcontractorsPage />), { listSubcontractors, getPortfolioKpis, ...extra });
  return { listSubcontractors, getPortfolioKpis };
}

describe('Subcontractors across projects (D42)', () => {
  it('lists the directory of every project by default, with the project count, for the Shop Drawings log', async () => {
    const { listSubcontractors, getPortfolioKpis } = renderPortfolio([entry(sub('alfuttaim', 'Al Futtaim', 30, 0.5), 3)]);
    const table = await screen.findByRole('table', { name: 'Subcontractors' });
    const row = (await within(table).findByText('Al Futtaim')).closest('tr') as HTMLElement;
    expect(within(table).getByRole('columnheader', { name: /Projects/ })).toBeTruthy();
    expect(row.textContent).toContain('3');
    expect(listSubcontractors).toHaveBeenCalledWith({ logType: 'SD' });
    expect(getPortfolioKpis).toHaveBeenCalledWith({ logType: 'SD' });
    expect(chosenProject()).toBe('');
  });

  it("opens the subcontractor's page on a row, carrying the log", async () => {
    resetUrl('logType=MS&discipline=ARC');
    renderPortfolio([entry(sub('alfuttaim', 'Al Futtaim', 30, 0.5))]);
    fireEvent.click(await screen.findByText('Al Futtaim'));
    expect(currentPath()).toBe('/subcontractors/alfuttaim');
    expect(currentSearch().get('logType')).toBe('MS');
    expect(currentSearch().get('discipline')).toBeNull();
    expect(currentSearch().get('project')).toBeNull();
  });

  it('opens the register on the rows that name no subcontractor, with the filters of the page', async () => {
    resetUrl('logType=AB&discipline=ARC');
    renderPortfolio([entry(sub('(none)', '(none)', 4, null))]);
    fireEvent.click(await screen.findByText('(none)'));
    expect(currentPath()).toBe('/submittals');
    expect(Object.fromEntries(currentSearch())).toEqual({ logType: 'AB', discipline: 'ARC', subcontractor: '(none)' });
  });

  it('switches to one project with the scope bar\'s project picker, written as `project`', async () => {
    const getKpis = vi.fn(withSubs([sub('a', 'Alpha', 10, 0.5)]));
    renderPortfolio([], { getKpis });
    await screen.findByText('No subcontractors yet');
    await pickProject('p1');
    await waitFor(() => expect(currentSearch().get('project')).toBe('p1'));
  });

  it('keeps the directory on screen, dimmed and busy, until the chosen project’s figures arrive (D55)', async () => {
    let answer: (value: KpiSummary) => void = () => undefined;
    const getKpis = vi.fn(() => new Promise<KpiSummary>((resolve) => (answer = resolve)));
    renderPortfolio([entry(sub('alfuttaim', 'Al Futtaim', 30, 0.5), 3)], { getKpis });
    await screen.findByText('Al Futtaim');
    await pickProject('p1');
    await waitFor(() => expect(getKpis).toHaveBeenCalled());
    const kept = screen.getByText('Al Futtaim');
    expect(kept.closest('[aria-busy="true"]')).not.toBeNull();
    expect(document.querySelector('.ui-skeleton')).toBeNull();
    answer({ ...kpis, subcontractors: [sub('a', 'Alpha', 10, 0.5)] });
    expect(await screen.findByText('Alpha')).toBeTruthy();
    expect(screen.queryByText('Al Futtaim')).toBeNull();
    expect(screen.getByText('Alpha').closest('[aria-busy="true"]')).toBeNull();
  });
});

describe('Subcontractors of one project', () => {
  it('shows the KPI ledger in percentages and the league table in counts, as the KPI summary returned them', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5), sub('b', 'Beta', 20, 0.9524), sub('c', 'Gamma', 0, null)]));
    const table = await screen.findByRole('table', { name: 'Subcontractors' });
    await screen.findByText('Alpha');
    const beta = within(table).getByText('Beta').closest('tr') as HTMLElement;
    expect(beta.textContent).toContain('95.2%');
    expect((within(table).getByText('Gamma').closest('tr') as HTMLElement).textContent).toContain('–');
    expect(within(table).queryByRole('columnheader', { name: /Projects/ })).toBeNull();
    expect(screen.getByTestId('kpi-approved-value').textContent).toBe('95.2%');
    expect(screen.queryByTestId('kpi-total-value')).toBeNull();
    // The header names the count only: the project is shown in the scope bar, not repeated under the title.
    expect(screen.getByText('1,695 latest submittals')).toBeTruthy();
  });

  it('draws each row as a distribution bar of the API counts, named for screen readers', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5)]));
    const bar = await screen.findByRole('img', { name: 'Approved 1 · Revise / rejected 1 · Under review 1 · of 10' });
    expect(bar.querySelectorAll('[data-segment]')).toHaveLength(3);
  });

  it('starts with the most Revise / rejected and follows the chosen order', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5, 1), sub('b', 'Beta', 20, 0.9, 5), sub('c', 'Gamma', 5, 0.2, 3)]));
    const table = await screen.findByRole('table', { name: 'Subcontractors' });
    await screen.findByText('Alpha');
    expect(names(table)).toEqual(['Beta', 'Gamma', 'Alpha']);
    fireEvent.click(within(table).getByRole('button', { name: /^Total/ }));
    fireEvent.click(within(table).getByRole('button', { name: /^Total/ }));
    expect(names(table)).toEqual(['Beta', 'Alpha', 'Gamma']);
  });

  it('finds a row by the search, and says when nothing matches', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5, 1), sub('b', 'Beta', 20, 0.9, 5)]));
    await screen.findByText('Alpha');
    const search = screen.getByRole('searchbox', { name: 'Search subcontractors' });
    fireEvent.change(search, { target: { value: 'alp' } });
    await waitFor(() => expect(screen.queryByText('Beta')).toBeNull());
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(await screen.findByText('No subcontractors match')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Alpha')).toBeTruthy();
  });

  it('opens the register on what a ledger figure counts', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5)]));
    fireEvent.click(await screen.findByRole('button', { name: /^Revise \/ rejected / }));
    expect(currentPath()).toBe('/submittals');
    expect(currentSearch().get('project')).toBe('p1');
    expect(currentSearch().get('status')).toBe('C,D');
  });

  it("opens the subcontractor's page on that project", async () => {
    renderProject(withSubs([sub('alpha', 'Alpha', 10, 0.5)]));
    fireEvent.click(await screen.findByText('Alpha'));
    expect(currentPath()).toBe('/subcontractors/alpha');
    expect(currentSearch().get('project')).toBe('p1');
  });

  it('sends the filters and the log to the API, without a subcontractor filter control', async () => {
    resetUrl('logType=AB&location2=Block%20A');
    const getKpis = vi.fn(() => Promise.resolve(kpis));
    renderProject(getKpis);
    await screen.findByRole('table', { name: 'Subcontractors' });
    expect(getKpis).toHaveBeenCalledWith('p1', { logType: 'AB', location2: ['Block A'] });
    expect(screen.getByRole('radio', { name: 'As Built' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByLabelText('Subcontractor')).toBeNull();
  });

  it('explains an empty project and an empty filter result', async () => {
    renderProject(() => Promise.resolve(emptyKpis));
    expect(await screen.findByText('No subcontractors yet')).toBeTruthy();
    cleanup();
    resetUrl('discipline=ARC');
    renderProject(() => Promise.resolve(emptyKpis));
    expect(await screen.findByText('No subcontractors match')).toBeTruthy();
  });

  it('shows an error with a retry when the figures cannot be loaded', async () => {
    renderProject(() => Promise.reject(new Error('boom')));
    expect(await screen.findByText('We could not load this screen', undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('has no Project picker nor Log switch of its own: one of each, in the scope bar (ADR-0026)', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5)]));
    await screen.findByText('Alpha');
    expect(screen.getAllByRole('combobox', { name: 'Project' })).toHaveLength(1);
    expect(screen.getAllByRole('radiogroup', { name: 'Log' })).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Filters' }).contains(screen.getByRole('radiogroup', { name: 'Log' }))).toBe(false);
  });
});
