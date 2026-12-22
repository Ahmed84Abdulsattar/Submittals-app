import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PortfolioSubmittalQuery, Submittal, SubmittalPage } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { kpis, project } from '@/shared/project/test-utils';
import { weekStart } from './lib/look-ahead';
import { LookAheadPage } from './look-ahead-page';

vi.mock('next/navigation', () => navigationMock('/look-ahead'));

beforeEach(() => {
  resetUrl();
  window.sessionStorage.clear();
});
afterEach(cleanup);

const row = (id: string, over: Partial<Submittal>): Submittal =>
  ({ id, projectId: project.id, logType: 'SD', submittalRef: id, rev: 0, title: `Title ${id}`, subcontractor: 'Al Nasr', plannedSubmissionDate: null, dueDate: null, ...over }) as Submittal;

const PLANNED = [row('SD-1', { plannedSubmissionDate: '2026-10-20' }), row('SD-2', { plannedSubmissionDate: '2026-10-23' }), row('SD-3', { plannedSubmissionDate: '2026-10-28', subcontractor: null })];
const BACK = [row('SD-9', { dueDate: '2026-10-21' })];
const page = (items: Submittal[]): SubmittalPage => ({ items, page: 1, pageSize: 25, total: items.length, totalPages: items.length === 0 ? 0 : 1 });

function methods(planned = PLANNED, back = BACK) {
  return {
    getPortfolioKpis: vi.fn(() => Promise.resolve({ ...kpis, tiles: { ...kpis.tiles, lateVsPlan: { count: 2, rate: 0.5 } } })),
    listPortfolioSubmittals: vi.fn((q: PortfolioSubmittalQuery) => Promise.resolve(page(q.lookAhead?.startsWith('SUBMIT') ? planned : back))),
  };
}

describe('weekStart', () => {
  it('is the Monday of the week, also for a Sunday and over a month end', () => {
    expect(weekStart('2026-10-19')).toBe('2026-10-19');
    expect(weekStart('2026-10-25')).toBe('2026-10-19');
    expect(weekStart('2026-11-01')).toBe('2026-10-26');
  });
});

describe('Look-ahead', () => {
  it('lists what is planned by week, the nearest first, and counts both lists', async () => {
    const api = methods();
    renderScreen(<LookAheadPage />, api);
    const table = await screen.findByRole('table', { name: 'Planned for submission' });
    const text = within(table).getAllByRole('row').slice(1).map((r) => r.textContent ?? '');
    expect(text[0]).toMatch(/^Week of .*19 Oct 2026/);
    expect(text[1]).toContain('SD-1');
    expect(text[3]).toMatch(/^Week of .*26 Oct 2026/);
    expect(text[4]).toContain('Not named');
    expect(screen.getByRole('tab', { name: /^To submit/ }).textContent).toContain('3');
    expect(screen.getByRole('tab', { name: /^Due back/ }).textContent).toContain('1');
    expect(api.listPortfolioSubmittals).toHaveBeenCalledWith({ logType: 'SD', lookAhead: 'SUBMIT_14', sort: { field: 'plannedSubmissionDate', direction: 'asc' }, page: 1, pageSize: 25 });
    // The scope bar names the scope: the header is the title alone, no tagline and no project name.
    expect(screen.getByRole('heading', { level: 1, name: 'Look-ahead' }).closest('header')?.textContent).toBe('Look-ahead');
    expect(screen.queryByText(/What is planned for submission/)).toBeNull();
  });

  it('switches to four weeks and stays on the open list', async () => {
    const api = methods();
    renderScreen(<LookAheadPage />, api);
    fireEvent.click(await screen.findByRole('tab', { name: /^Due back/ }));
    expect(await screen.findByRole('table', { name: 'Due back from the consultant' })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: '4 weeks' }));
    await waitFor(() => expect(api.listPortfolioSubmittals).toHaveBeenCalledWith(expect.objectContaining({ lookAhead: 'RETURN_28' })));
    expect(screen.getByRole('tab', { name: /^Due back/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('narrows to the project in the URL (chosen in the scope bar) and has no Project or Log control of its own', async () => {
    resetUrl(`project=${project.id}`);
    const getKpis = vi.fn(() => Promise.resolve(kpis));
    renderScreen(<LookAheadPage />, { ...methods(), getKpis });
    await screen.findByText('Title SD-1');
    expect(screen.queryByRole('combobox', { name: 'Project' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Log' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).closest('header')?.textContent).not.toContain(project.name);
  });

  it('opens a submittal in the register', async () => {
    renderScreen(<LookAheadPage />, methods());
    fireEvent.click(await screen.findByText('Title SD-1'));
    await waitFor(() => expect(currentPath()).toBe('/submittals'));
    expect(Object.fromEntries(currentSearch())).toEqual({ project: project.id, open: 'SD-1' });
  });

  it('names what is already past its date, with the way to it', async () => {
    renderScreen(<LookAheadPage />, methods());
    const late = await screen.findByRole('region', { name: 'Already past their date' });
    const hrefs = within(late).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/submittals?lateVsPlan=true', '/submittals?overdue=true']);
  });

  it('splits the overdue rows by how late they are; each opens its rows, an empty one is no link', async () => {
    const overdueAges = [{ from: 1, to: 7, count: 8 }, { from: 8, to: 14, count: 3 }, { from: 15, to: 30, count: 0 }, { from: 31, to: null, count: 1 }];
    renderScreen(<LookAheadPage />, { ...methods(), getPortfolioKpis: () => Promise.resolve({ ...kpis, overdueAges }) });
    const ages = await screen.findByRole('list', { name: 'How late the consultant is' });
    expect(within(ages).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['1 to 7 days: 8', '8 to 14 days: 3', '15 to 30 days: 0', '31 days or more: 1']);
    // The count sits on a line of its own under the range.
    const [range, , count] = Array.from(within(ages).getAllByRole('link')[0]?.children ?? []);
    expect([range?.className, count?.className].every((c) => c?.split(' ').includes('block'))).toBe(true);
    const hrefs = within(ages).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/submittals?overdueMin=1&overdueMax=7', '/submittals?overdueMin=8&overdueMax=14', '/submittals?overdueMin=31']);
  });

  it('heads the due dates that passed after the Excel was saved with their own group, above the weeks', async () => {
    const before = row('SD-7', { dueDate: '2026-10-12' });
    // The KPI answer of the page is of 20 Oct 2026: a row due on that day has not passed.
    const onTheDay = row('SD-8', { dueDate: kpis.reportDate });
    renderScreen(<LookAheadPage />, methods(PLANNED, [before, onTheDay, ...BACK]));
    fireEvent.click(await screen.findByRole('tab', { name: /^Due back/ }));
    const table = await screen.findByRole('table', { name: 'Due back from the consultant' });
    await within(table).findByText('Date passed, not overdue in the Excel yet');
    const text = within(table).getAllByRole('row').slice(1).map((r) => r.textContent ?? '');
    expect(text[0]).toBe('Date passed, not overdue in the Excel yet');
    expect(text[1]).toContain('SD-7');
    expect(text[2]).toMatch(/^Week of .*19 Oct 2026/);
    expect(text[3]).toContain('SD-8');
    expect(text[4]).toContain('SD-9');
    // The planned list never has such a group: a passed planned date is late, not ahead.
    fireEvent.click(screen.getByRole('tab', { name: /^To submit/ }));
    const planned = await screen.findByRole('table', { name: 'Planned for submission' });
    expect(within(planned).queryByText('Date passed, not overdue in the Excel yet')).toBeNull();
  });

  it('says when nothing is coming', async () => {
    renderScreen(<LookAheadPage />, methods([], []));
    expect(await screen.findByText('Nothing is planned for submission in these weeks.')).toBeTruthy();
  });
});
