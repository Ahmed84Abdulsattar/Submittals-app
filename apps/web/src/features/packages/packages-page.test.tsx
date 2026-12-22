import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogType, PackageBreakdown, PackageCounts } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { pickProject } from '@/shared/filters/test-pick-project';
import { renderScreen } from '@/shared/filters/test-utils';
import { project, projectMethods } from '@/shared/project/test-utils';
import { withScopeBar } from '@/shared/layout/test-scope';
import { PackagesPage } from './packages-page';

vi.mock('next/navigation', () => navigationMock('/packages'));

beforeEach(() => {
  // The project is chosen in the scope bar; with All projects the page asks for one.
  resetUrl('project=p1');
  window.sessionStorage.clear();
});
afterEach(cleanup);

const counts = (total: number, over: Partial<PackageCounts> = {}): PackageCounts => ({
  total, approved: 0, underReview: 0, reviseOrRejected: 0, overdue: 0, lateVsPlan: 0, approvalRate: 0, ...over,
});

const breakdown = (projectId = 'p1', logType: LogType = 'SD', over: Partial<PackageBreakdown> = {}): PackageBreakdown => ({
  projectId,
  logType,
  reportDate: '2026-10-19',
  hasPackages: logType !== 'MS',
  packages:
    logType === 'MS'
      ? []
      : [
          { key: 'p02', name: 'P02', ...counts(4, { approved: 1, approvalRate: 0.25 }) },
          { key: 'p01', name: 'P01 & Podium', ...counts(10, { approved: 5, underReview: 2, reviseOrRejected: 1, overdue: 1, lateVsPlan: 1, approvalRate: 0.5 }) },
          { key: 'zone a, b', name: 'Zone A, B', ...counts(1) },
          { key: '(not set)', name: '(not set)', ...counts(3) },
        ],
  totals: counts(18, { approved: 6, underReview: 2, reviseOrRejected: 1, overdue: 1, lateVsPlan: 1, approvalRate: 0.3333 }),
  fileLastSavedAt: '2026-10-18T09:00:00.000Z',
  ...over,
});

const methods = () => ({
  getPackages: vi.fn((id: string, logType: LogType) => Promise.resolve(breakdown(id, logType))),
});

const table = () => screen.findByRole('table', { name: 'Packages, Shop Drawings' });
const names = (el: HTMLElement) =>
  within(el).getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0]?.textContent);
const hrefOf = (el: HTMLElement, name: string) => {
  const url = new URL(within(el).getByRole('link', { name }).getAttribute('href') ?? '', 'http://x');
  return { path: url.pathname, query: Object.fromEntries(url.searchParams) };
};

describe('Packages', () => {
  it('shows the packages in the order of the API, the blank group by name and the whole log last', async () => {
    renderScreen(<PackagesPage />, methods());
    const el = await table();
    expect(names(el)).toEqual(['P02', 'P01 & Podium', 'Zone A, B', 'No Location 1 in the log', 'All packages']);
    const podium = within(el).getAllByRole('row')[2] as HTMLElement;
    expect(within(podium).getAllByRole('cell').slice(1).map((c) => c.textContent)).toEqual(['10', '5', '2', '1', '1', '1', '50.0%']);
    // The count only: the scope bar names the project.
    const header = screen.getByRole('heading', { level: 1, name: 'Packages' }).closest('header');
    expect(within(header as HTMLElement).getByText('18 latest submittals')).toBeTruthy();
    expect(header?.textContent).not.toContain('Project i128');
    expect(screen.getByText(/as written in the Excel, saved 18 Oct 2026 · 13:00/)).toBeTruthy();
  });

  it('shows counts; the approval rate is the only percentage of a row', async () => {
    renderScreen(<PackagesPage />, methods());
    for (const row of within(await table()).getAllByRole('row').slice(1))
      expect(within(row).getAllByRole('cell').filter((c) => c.textContent?.includes('%'))).toHaveLength(1);
  });

  it('links a package, the blank group and the whole log to the register', async () => {
    renderScreen(<PackagesPage />, methods());
    const el = await table();
    expect(hrefOf(el, 'P01 & Podium')).toEqual({ path: '/submittals', query: { project: 'p1', location1: 'P01 & Podium' } });
    expect(hrefOf(el, 'No Location 1 in the log').query).toEqual({ project: 'p1', location1: '(not set)' });
    expect(hrefOf(el, 'All packages').query).toEqual({ project: 'p1' });
    // A comma separates values in the URL, so the one in the name is written as %2C.
    expect(hrefOf(el, 'Zone A, B').query).toEqual({ project: 'p1', location1: 'Zone A%2C B' });
  });

  it('opens the same register link from anywhere on the row', async () => {
    renderScreen(<PackagesPage />, methods());
    const row = within(await table()).getAllByRole('row')[2] as HTMLElement;
    fireEvent.click(within(row).getAllByRole('cell').at(-1) as HTMLElement);
    expect(currentPath()).toBe('/submittals');
    expect(Object.fromEntries(currentSearch())).toEqual({ project: 'p1', location1: 'P01 & Podium' });
  });

  it('sorts the packages and keeps the whole log last', async () => {
    renderScreen(<PackagesPage />, methods());
    const el = await table();
    fireEvent.click(within(el).getByRole('button', { name: /^Total/ }));
    await waitFor(() => expect(names(el)).toEqual(['Zone A, B', 'No Location 1 in the log', 'P02', 'P01 & Podium', 'All packages']));
  });

  it('asks for one log at a time, chosen in the scope bar, and keeps it in the URL', async () => {
    const api = methods();
    renderScreen(withScopeBar(<PackagesPage />), api);
    await table();
    expect(api.getPackages).toHaveBeenCalledWith('p1', 'SD');
    fireEvent.click(screen.getByRole('radio', { name: 'As Built' }));
    expect(await screen.findByRole('table', { name: 'Packages, As Built' })).toBeTruthy();
    expect(api.getPackages).toHaveBeenLastCalledWith('p1', 'AB');
    expect(currentSearch().get('logType')).toBe('AB');
  });

  it('says plainly that Materials have no packages, with the way to the register', async () => {
    resetUrl('project=p1&logType=MS');
    renderScreen(<PackagesPage />, methods());
    expect(await screen.findByText('The Materials log has no packages')).toBeTruthy();
    expect(screen.getByText(/no Location 1 column/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open the register' }));
    expect(currentPath()).toBe('/submittals');
    expect(Object.fromEntries(currentSearch())).toEqual({ project: 'p1', logType: 'MS' });
  });

  it('explains a log where no row has a Location 1, and an empty log', async () => {
    const blank = breakdown('p1', 'SD', { packages: [{ key: '(not set)', name: '(not set)', ...counts(18) }] });
    renderScreen(<PackagesPage />, { getPackages: () => Promise.resolve(blank) });
    const title = await screen.findByText('No submittal of this log has a Location 1');
    // The shared inline note: role note, warning tone.
    expect(title.closest('[role="note"]')?.getAttribute('data-tone')).toBe('warning');
    expect(names(await table())).toEqual(['No Location 1 in the log', 'All packages']);
    cleanup();
    const empty = breakdown('p1', 'SD', { packages: [], totals: counts(0, { approvalRate: null }) });
    renderScreen(<PackagesPage />, { getPackages: () => Promise.resolve(empty) });
    expect(await screen.findByText('No submittals in this log')).toBeTruthy();
  });

  it('asks for a project in a card whose button opens the project list of the scope bar', async () => {
    resetUrl();
    renderScreen(withScopeBar(<PackagesPage />), { ...methods(), ...projectMethods() });
    const title = await screen.findByRole('heading', { name: 'Choose a project' });
    expect(title.closest('.ui-card, section, article')).toBeTruthy();
    const field = within(screen.getByTestId('scope-bar')).getByRole('combobox', { name: 'Project' });
    await waitFor(() => expect(field).toHaveProperty('disabled', false));
    expect(field.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Open the project list' }));
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('option', { name: /Project i128/ })).toBeTruthy();
  });

  it('asks for a project with All projects, never opening a remembered or a first one; a chosen one opens', async () => {
    const list = (await projectMethods([{ ...project, id: 'p0', code: 'i121' }, project]).listProjects?.())?.items ?? [];
    const items = list.map((p) => ({ ...p, logTypes: p.id === 'p0' ? ['MS' as const] : ['SD' as const, 'MS' as const] }));
    const projects = { ...projectMethods(), listProjects: () => Promise.resolve({ items }) };
    const api = methods();
    resetUrl();
    window.sessionStorage.setItem('innovo.project', 'p1');
    renderScreen(<PackagesPage />, { ...api, ...projects });
    expect(await screen.findByText('Choose a project')).toBeTruthy();
    expect(screen.getByText('Pick a project in the bar at the top of the page to see its packages.')).toBeTruthy();
    expect(api.getPackages).not.toHaveBeenCalled();
    cleanup();
    // A Materials-only project: the scope bar moves to its one log.
    resetUrl('project=p0');
    renderScreen(withScopeBar(<PackagesPage />), { ...methods(), ...projects });
    expect(await screen.findByText('The Materials log has no packages')).toBeTruthy();
  });

  it('switches the project in the scope bar', async () => {
    const api = methods();
    renderScreen(withScopeBar(<PackagesPage />), { ...api, ...projectMethods([project, { ...project, id: 'p2', code: 'i125', name: 'Marina Heights' }]) });
    await table();
    await pickProject('p2');
    await waitFor(() => expect(api.getPackages).toHaveBeenLastCalledWith('p2', 'SD'));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Packages' }).closest('header')?.textContent).toContain('18 latest submittals'));
  });

  it('shows an error with a retry', async () => {
    renderScreen(<PackagesPage />, { getPackages: () => Promise.reject(new Error('boom')) });
    expect(await screen.findByText('We could not load this screen', undefined, { timeout: 8000 })).toBeTruthy();
  });
});
