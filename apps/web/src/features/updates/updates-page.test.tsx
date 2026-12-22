import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clickTwice } from '@/shared/api/test-click-twice';
import type { DataChecks, DataChecksQuery, Permission, PortfolioUpdates, ProjectUpdates, UpdatesQuery } from '@innovo/contracts';
import { pageGroups } from '@innovo/domain';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { project } from '@/shared/project/test-utils';
import { UpdatesPage } from './updates-page';

vi.mock('next/navigation', () => navigationMock('/updates'));

beforeEach(() => {
  resetUrl(`project=${project.id}`);
  window.sessionStorage.clear();
});
afterEach(cleanup);

const at = (id: string) => ({ id, submittalRef: id, rev: 1, title: `Title ${id}`, subcontractor: 'Al Nasr' });
/** 50 characters without a space, as some projects write them. */
const longRef = (n: number) => `INN-I128-SUB-STR-B2-PODIUM-LEVEL-03-DRAWING-${String(n).padStart(6, '0')}`;
const moved = Array.from({ length: 240 }, (_, i) => ({ ...at(longRef(i + 1)), before: '2026-12-01', after: i === 0 ? null : '2026-12-30' }));
const updates: ProjectUpdates = {
  logType: 'SD',
  period: 'LATEST',
  lastFile: { name: 'i128 SD Log.xlsx', readAt: '2026-12-14T06:05:00.000Z' },
  groups: [
    { id: 'APPROVED', count: 1, found: 1, items: [{ ...at('SD-1'), before: 'C', after: 'B' }] },
    { id: 'NEWLY_OVERDUE', count: 1, found: 1, items: [{ ...at('SD-2'), before: null, after: 3 }] },
    { id: 'PLAN_MOVED', count: 240, found: 240, items: moved },
  ],
};
const checks: DataChecks = {
  logType: 'SD',
  rows: 1,
  groups: [{ id: 'CODE_WITHOUT_RETURN_DATE', count: 1, found: 1, items: [{ ...at('SD-9'), fileName: 'i128 SD Log.xlsx', sheet: 'SD Log', excelRow: 41 }] }],
  lookAlikes: [{ name: 'Al Nsar', rows: 1, like: 'Al Nasr', likeRows: 12 }],
};

function setup(over: { updates?: ProjectUpdates; checks?: DataChecks } = {}, permissions?: readonly Permission[]) {
  const api = {
    // Pages and searches by the rule the API uses.
    getUpdates: vi.fn((_id: string, query: UpdatesQuery) => {
      const all = over.updates ?? updates;
      return Promise.resolve({ ...all, period: query.period, groups: pageGroups(all.groups, query) });
    }),
    getDataChecks: vi.fn((_id: string, query: DataChecksQuery) => {
      const all = over.checks ?? checks;
      return Promise.resolve({ ...all, groups: pageGroups(all.groups, query) });
    }),
    mergeSubcontractors: vi.fn(() => Promise.reject(new Error('down'))),
  };
  renderScreen(<UpdatesPage />, api, permissions);
  return api;
}
const openFix = async () => fireEvent.click(await screen.findByRole('tab', { name: /^To fix in the Excel/ }));

const NONE = { APPROVED: 0, REJECTED: 0, SUBMITTED: 0, NEWLY_OVERDUE: 0, NEW: 0, PLAN_MOVED: 0, OTHER: 0, REMOVED: 0 };
const overview = (n: number): PortfolioUpdates => ({
  logType: 'SD',
  period: 'WEEK',
  total: { listed: n, groups: { ...NONE, NEW: n } },
  projects: Array.from({ length: n + 1 }, (_, i) => ({ projectId: `p${i}`, code: `i${100 + i}`, name: `Tower ${i}`, listed: i, groups: { ...NONE, NEW: i } })),
});

describe('Updates of every project', () => {
  it('shows a line per project, the busiest first, and opens one with the same log and period', async () => {
    resetUrl('period=MONTH');
    const getPortfolioUpdates = vi.fn(() => Promise.resolve(overview(30)));
    renderScreen(<UpdatesPage />, { getPortfolioUpdates });
    const table = await screen.findByRole('table', { name: /^What changed per project/ });
    expect(getPortfolioUpdates).toHaveBeenCalledWith({ logType: 'SD', period: 'MONTH' });
    expect(within(table).getAllByRole('row')).toHaveLength(21);
    expect(within(table).getAllByRole('link')[0]?.textContent).toBe('Tower 30');
    expect(screen.getByRole('button', { name: 'Show all 30' })).toBeTruthy();
    // A project without a change is named in one line, not in a row of zeros.
    expect(screen.getByText('No change in this period: i100.')).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a project' }), { target: { value: 'i107' } });
    fireEvent.click(within(table).getByText('i107'));
    expect(currentPath()).toBe('/updates');
    expect(Object.fromEntries(currentSearch())).toEqual({ project: 'p7', logType: 'SD', period: 'WEEK' });
  });

  it('offers days only, and says so when nothing changed anywhere', async () => {
    resetUrl();
    renderScreen(<UpdatesPage />, { getPortfolioUpdates: () => Promise.resolve(overview(0)) });
    expect(await screen.findByText('Nothing changed in any project in this period.')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Latest file' })).toBeNull();
    expect(screen.getByRole('radio', { name: '7 days' })).toBeTruthy();
  });
});

describe('Updates', () => {
  it('has no Project or Log control of its own: both are chosen once in the scope bar', async () => {
    setup();
    expect(await screen.findByRole('radio', { name: '7 days' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Project' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Log' })).toBeNull();
  });

  it('shows every kind of change with its count and one list at a time, the first one to begin with', async () => {
    setup();
    expect(await screen.findByText(/^Latest file with a change: i128 SD Log.xlsx, read 14 Dec 2026/)).toBeTruthy();
    // The title is the panel label.
    // The scope bar names the project: the header is the title alone.
    expect(screen.getByRole('heading', { level: 1, name: 'Log changes' }).closest('header')?.textContent).toBe('Log changes');
    const approved = screen.getByRole('table', { name: 'Approved by the consultant' });
    // The consultant's answer is shown as the Register's status chips, the old one first.
    expect(within(approved).getAllByRole('img').map((chip) => chip.getAttribute('aria-label'))).toEqual(['C', 'B']);
    expect(within(approved).getByText('changed to')).toBeTruthy();
    const kinds = within(screen.getByRole('list', { name: 'Kind of change' })).getAllByRole('button');
    expect(kinds.map((k) => [k.textContent, k.getAttribute('aria-pressed')])).toEqual([
      ['1 Approved by the consultant', 'true'],
      ['1 Became overdue', 'false'],
      ['240 Planned date changed', 'false'],
    ]);
    fireEvent.click(screen.getByRole('button', { name: '1 Became overdue' }));
    expect(within(screen.getByRole('table', { name: 'Became overdue' })).getByText('3 days overdue')).toBeTruthy();
    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('counts the same on the tab, on the kinds and in the paging, and reaches the last row', async () => {
    const api = setup();
    fireEvent.click(await screen.findByRole('button', { name: '240 Planned date changed' }));
    expect(screen.getByRole('tab', { name: /^What changed/ }).textContent).toBe('What changed242');
    expect(screen.getByText('Showing 1 to 25 of 240')).toBeTruthy();
    expect(screen.getByText('1 Dec 2026 → –')).toBeTruthy();
    for (let page = 2; page <= 10; page++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      await waitFor(() => expect(api.getUpdates).toHaveBeenLastCalledWith(project.id, { logType: 'SD', period: 'LATEST', group: 'PLAN_MOVED', page }));
    }
    expect(await screen.findByText(longRef(240))).toBeTruthy();
    expect(screen.getByText('Showing 226 to 240 of 240')).toBeTruthy();
    expect(screen.getByRole('tab', { name: /^What changed/ }).textContent).toBe('What changed242');
    // Another kind starts on its own first page.
    fireEvent.click(screen.getByRole('button', { name: '1 Became overdue' }));
    expect(screen.getByText('3 days overdue')).toBeTruthy();
  });

  it('searches a long list by reference, title or subcontractor and says how many match', async () => {
    const api = setup();
    fireEvent.click(await screen.findByRole('button', { name: '240 Planned date changed' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search this list' }), { target: { value: 'drawing-00024' } });
    expect(await screen.findByText('1 of 240 match')).toBeTruthy();
    expect(api.getUpdates).toHaveBeenLastCalledWith(project.id, { logType: 'SD', period: 'LATEST', group: 'PLAN_MOVED', q: 'drawing-00024', page: 1 });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search this list' }), { target: { value: 'nothing like it' } });
    expect(await screen.findByText('No row matches the search')).toBeTruthy();
    expect(screen.getByRole('button', { name: '240 Planned date changed' })).toBeTruthy();
  });

  it('goes back to the last page when the list got shorter', async () => {
    const api = setup();
    fireEvent.click(await screen.findByRole('button', { name: '240 Planned date changed' }));
    const [approved, overdue] = updates.groups;
    if (!approved || !overdue) throw new Error('no groups');
    // A new file was read: 30 rows are left when the next page is asked for twice.
    const shorter = { ...updates, groups: [approved, overdue, { id: 'PLAN_MOVED' as const, count: 30, found: 30, items: moved.slice(0, 30) }] };
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Showing 26 to 50 of 240')).toBeTruthy();
    api.getUpdates.mockImplementation((_id, query) => Promise.resolve({ ...shorter, period: query.period, groups: pageGroups(shorter.groups, query) }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(api.getUpdates).toHaveBeenLastCalledWith(project.id, expect.objectContaining({ page: 3 })));
    // Page 2 is asked again: what it held belongs to the file before.
    expect(await screen.findByText(/^Page 2 of/)).toBeTruthy();
  });

  it('opens a row in the register and asks again for another period', async () => {
    const api = setup();
    fireEvent.click(await screen.findByRole('radio', { name: '7 days' }));
    await waitFor(() => expect(api.getUpdates).toHaveBeenCalledWith(project.id, { logType: 'SD', period: 'WEEK' }));
    fireEvent.click(await screen.findByText('Title SD-1'));
    await waitFor(() => expect(currentPath()).toBe('/submittals'));
    // Shop Drawings is the default log, so the link leaves it out (D40), as every register link does.
    expect(Object.fromEntries(currentSearch())).toEqual({ project: project.id, open: 'SD-1' });
  });

  it('keeps tab, list, search and page in the URL, so Back from a row returns to the same place', async () => {
    const api = setup();
    fireEvent.click(await screen.findByRole('button', { name: '240 Planned date changed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText(longRef(26))).toBeTruthy();
    expect(Object.fromEntries(currentSearch())).toEqual({ project: project.id, kind: 'PLAN_MOVED', page: '2' });
    const place = currentSearch().toString();
    fireEvent.click(screen.getByText(longRef(26)));
    expect(currentPath()).toBe('/submittals');
    cleanup();

    resetUrl(place);
    setup();
    expect(await screen.findByText('Showing 26 to 50 of 240')).toBeTruthy();
    // The other tab starts on its own first list, and this one is where it was left.
    await openFix();
    expect(Object.fromEntries(currentSearch())).toEqual({ project: project.id, tab: 'fix' });
    fireEvent.click(screen.getByRole('tab', { name: /^What changed/ }));
    expect(currentSearch().toString()).toBe(place);
    expect(api.getUpdates).not.toHaveBeenCalledWith(project.id, expect.objectContaining({ group: 'APPROVED' }));
    // Another period lists other rows: it starts on the first list.
    fireEvent.click(screen.getByRole('radio', { name: '7 days' }));
    expect(Object.fromEntries(currentSearch())).toEqual({ project: project.id, period: 'WEEK' });
  });

  it('ignores a list or page in the URL that does not exist', async () => {
    resetUrl(`project=${project.id}&kind=NOT_A_KIND&page=-3`);
    const api = setup();
    expect(await screen.findByRole('table', { name: 'Approved by the consultant' })).toBeTruthy();
    expect(api.getUpdates).toHaveBeenCalledWith(project.id, { logType: 'SD', period: 'LATEST' });
  });

  it('says where in the Excel a mistake is and what to do', async () => {
    setup();
    await openFix();
    const table = await screen.findByRole('table', { name: 'Answered, but no Date Returned' });
    expect(within(table).getByText('41')).toBeTruthy();
    expect(screen.getByText(/^1 row has something to put right/)).toBeTruthy();
    expect(screen.getByText(/^Fill in the Date Returned/)).toBeTruthy();
    // One mistake and one pair of names: the tab counts what the two lists hold.
    expect(screen.getByRole('tab', { name: /^To fix in the Excel/ }).textContent).toBe('To fix in the Excel2');
  });

  it('pages through every mistake, and through every pair of names', async () => {
    const wrong = moved.map((m, i) => ({ id: m.id, submittalRef: m.submittalRef, rev: 0, title: m.title, subcontractor: null, fileName: 'i128 SD Log.xlsx', sheet: 'SD Log', excelRow: i + 9 }));
    const lookAlikes = Array.from({ length: 130 }, (_, i) => ({ name: `Firm ${i + 1} Steell`, rows: 1, like: `Firm ${i + 1} Steel`, likeRows: 2 }));
    const api = setup({ checks: { logType: 'SD', rows: 240, groups: [{ id: 'FUTURE_DATE', count: 240, found: 240, items: wrong }], lookAlikes } });
    await openFix();
    expect((await screen.findByRole('button', { name: '240 Submitted or returned in the future' })).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('tab', { name: /^To fix in the Excel/ }).textContent).toBe('To fix in the Excel370');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText(longRef(26))).toBeTruthy();
    expect(api.getDataChecks).toHaveBeenLastCalledWith(project.id, { logType: 'SD', group: 'FUTURE_DATE', page: 2 });
    fireEvent.click(screen.getByRole('button', { name: '130 Names that may be the same' }));
    for (let page = 2; page <= 6; page++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Firm 130 Steell')).toBeTruthy();
    expect(screen.getByText('Showing 126 to 130 of 130')).toBeTruthy();
  });

  it('a 50-character reference breaks inside its own column, the revision on a line of its own', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: '240 Planned date changed' }));
    const ref = screen.getByText(longRef(1));
    expect(ref.className).toContain('wrap-anywhere');
    expect(ref.closest('td')?.className).toContain('whitespace-normal');
    expect(ref.nextElementSibling?.textContent).toBe('Rev 1');
  });

  it('proposes look-alike names; only an administrator can count them as one', async () => {
    setup();
    await openFix();
    fireEvent.click(await screen.findByRole('button', { name: '1 Names that may be the same' }));
    expect((await screen.findByRole('list', { name: /^Subcontractor names that may be the same$/ })).textContent).toContain('Al Nsar (1 row) / Al Nasr (12 rows)');
    expect(screen.queryByRole('button', { name: /^Count as one/ })).toBeNull();
    cleanup();

    const api = setup({}, ['submittals:read', 'kpis:read', 'subcontractors:merge']);
    await openFix();
    fireEvent.click(await screen.findByRole('button', { name: '1 Names that may be the same' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Count as one: Al Nsar as Al Nasr' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Reason/ }), { target: { value: ' ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Count as one' }));
    expect(within(dialog).getByText('Write a reason.')).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Reason/ }), { target: { value: 'Same firm' } });
    clickTwice(within(dialog).getByRole('button', { name: 'Count as one' }));
    await waitFor(() => expect(api.mergeSubcontractors).toHaveBeenCalledWith({ from: 'Al Nsar', into: 'Al Nasr', reason: 'Same firm' }));
    expect(await within(dialog).findByText('The names could not be joined. Try again.')).toBeTruthy();
    expect(api.mergeSubcontractors).toHaveBeenCalledTimes(1);
  });

  it('says so when nothing changed, the log is empty or no mistake was found', async () => {
    setup({ updates: { ...updates, groups: [] }, checks: { ...checks, rows: 0, groups: [], lookAlikes: [] } });
    expect(await screen.findByText('Nothing changed in this period.')).toBeTruthy();
    await openFix();
    expect(await screen.findByText('No mistakes found in this log.')).toBeTruthy();
    cleanup();
    resetUrl(`project=${project.id}`);
    setup({ updates: { ...updates, lastFile: null, groups: [] } });
    expect(await screen.findByText('This log is empty.')).toBeTruthy();
  });
});
