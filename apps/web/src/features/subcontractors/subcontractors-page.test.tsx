import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KpiSummary, SubcontractorDirectoryEntry, SubcontractorKpis } from '@innovo/contracts';
import type { ApiClient } from '@/shared/api';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { emptyKpis, kpis } from '@/shared/project/test-utils';
import { SubcontractorsPage } from './subcontractors-page';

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
    .map((row) => within(row).getAllByRole('cell')[1]?.textContent ?? '');
}

const ranks = () => screen.getAllByTestId('league-rank').map((el) => el.textContent);

/** One project chosen (`projectIds=p1`): the project's KPI summary carries the rows. */
function renderProject(getKpis: () => Promise<KpiSummary>, extra: Partial<ApiClient> = {}) {
  const params = currentSearch();
  params.set('projectIds', 'p1');
  resetUrl(params.toString());
  return renderScreen(<SubcontractorsPage />, { getKpis, ...extra });
}

const withSubs = (subcontractors: SubcontractorKpis[]) => () => Promise.resolve({ ...kpis, subcontractors });

/** No project chosen: the portfolio KPIs and the directory across projects. */
function renderPortfolio(items: SubcontractorDirectoryEntry[], extra: Partial<ApiClient> = {}) {
  const listSubcontractors = vi.fn(() => Promise.resolve({ items }));
  const getPortfolioKpis = vi.fn(() => Promise.resolve(kpis));
  renderScreen(<SubcontractorsPage />, { listSubcontractors, getPortfolioKpis, ...extra });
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
    expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('');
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

  it('keeps the blank subcontractor row as a row without a page', async () => {
    renderPortfolio([entry(sub('(none)', '(none)', 4, null))]);
    fireEvent.click(await screen.findByText('(none)'));
    expect(currentPath()).toBe('');
  });

  it('switches to one project with the project picker', async () => {
    const getKpis = vi.fn(withSubs([sub('a', 'Alpha', 10, 0.5)]));
    renderPortfolio([], { getKpis });
    await screen.findByText('No subcontractors yet');
    await screen.findByRole('option', { name: 'Project i128' });
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'p1' } });
    await waitFor(() => expect(currentSearch().get('projectIds')).toBe('p1'));
  });

  it('keeps the directory on screen, dimmed and busy, until the chosen project’s figures arrive (D55)', async () => {
    let answer: (value: KpiSummary) => void = () => undefined;
    const getKpis = vi.fn(() => new Promise<KpiSummary>((resolve) => (answer = resolve)));
    renderPortfolio([entry(sub('alfuttaim', 'Al Futtaim', 30, 0.5), 3)], { getKpis });
    await screen.findByText('Al Futtaim');
    await screen.findByRole('option', { name: 'Project i128' });
    fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'p1' } });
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
    expect(screen.getByText('1,695 latest submittals', { exact: false })).toBeTruthy();
  });

  it('draws each row as a distribution bar of the API counts, named for screen readers', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5)]));
    const bar = await screen.findByRole('img', { name: 'Approved 1 · Revise / rejected 1 · Under review 1 · of 10' });
    expect(bar.querySelectorAll('[data-segment]')).toHaveLength(3);
  });

  it('ranks by Revise / rejected (most first) and re-ranks when the order changes', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5, 1), sub('b', 'Beta', 20, 0.9, 5), sub('c', 'Gamma', 5, 0.2, 3)]));
    const table = await screen.findByRole('table', { name: 'Subcontractors' });
    await screen.findByText('Alpha');
    expect(names(table)).toEqual(['Beta', 'Gamma', 'Alpha']);
    expect(ranks()).toEqual(['1', '2', '3']);
    fireEvent.click(within(table).getByRole('button', { name: /^Total/ }));
    fireEvent.click(within(table).getByRole('button', { name: /^Total/ }));
    expect(names(table)).toEqual(['Beta', 'Alpha', 'Gamma']);
  });

  it('keeps the league place of a row found by the search, and says when nothing matches', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5, 1), sub('b', 'Beta', 20, 0.9, 5)]));
    await screen.findByText('Alpha');
    const search = screen.getByRole('searchbox', { name: 'Search subcontractors' });
    fireEvent.change(search, { target: { value: 'alp' } });
    await waitFor(() => expect(screen.queryByText('Beta')).toBeNull());
    expect(ranks()).toEqual(['2']);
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

  it('keeps the Log control at equal segments (content fit is the register only)', async () => {
    renderProject(withSubs([sub('a', 'Alpha', 10, 0.5)]));
    await screen.findByText('Alpha');
    expect(screen.getByRole('radiogroup', { name: 'Log' }).getAttribute('data-fit')).toBeNull();
  });
});
