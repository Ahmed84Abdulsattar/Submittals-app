import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataChecks, Permission, ProjectUpdates, UpdatesQuery } from '@innovo/contracts';
import { currentPath, currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { project } from '@/shared/project/test-utils';
import { UpdatesPage } from './updates-page';

vi.mock('next/navigation', () => navigationMock('/updates'));

beforeEach(() => {
  resetUrl();
  window.sessionStorage.clear();
});
afterEach(cleanup);

const at = (id: string) => ({ id, submittalRef: id, rev: 1, title: `Title ${id}`, subcontractor: 'Al Nasr' });
const updates: ProjectUpdates = {
  logType: 'SD',
  period: 'LATEST',
  lastFile: { name: 'i128 SD Log.xlsx', readAt: '2026-12-14T06:05:00.000Z' },
  groups: [
    { id: 'APPROVED', count: 1, items: [{ ...at('SD-1'), before: 'C', after: 'B' }] },
    { id: 'NEWLY_OVERDUE', count: 1, items: [{ ...at('SD-2'), before: null, after: 3 }] },
    { id: 'PLAN_MOVED', count: 240, items: [{ ...at('SD-3'), before: '2026-12-01', after: null }] },
  ],
};
const checks: DataChecks = {
  logType: 'SD',
  rows: 1,
  groups: [{ id: 'CODE_WITHOUT_RETURN_DATE', count: 1, items: [{ ...at('SD-9'), fileName: 'i128 SD Log.xlsx', sheet: 'SD Log', excelRow: 41 }] }],
  lookAlikes: [{ name: 'Al Nsar', rows: 1, like: 'Al Nasr', likeRows: 12 }],
};

function setup(over: { updates?: ProjectUpdates; checks?: DataChecks } = {}, permissions?: readonly Permission[]) {
  const api = {
    getUpdates: vi.fn((_id: string, query: UpdatesQuery) => Promise.resolve({ ...(over.updates ?? updates), ...query })),
    getDataChecks: vi.fn(() => Promise.resolve(over.checks ?? checks)),
    mergeSubcontractors: vi.fn(() => Promise.reject(new Error('down'))),
  };
  renderScreen(<UpdatesPage />, api, permissions);
  return api;
}
const openFix = async () => fireEvent.click(await screen.findByRole('tab', { name: /^To fix in the Excel/ }));

describe('Updates', () => {
  it('names the latest file and opens the first kind of change; the others open on a click', async () => {
    setup();
    expect(await screen.findByText(/^Latest file with a change: i128 SD Log.xlsx, read 14 Dec 2026/)).toBeTruthy();
    const approved = screen.getByRole('table', { name: 'Approved by the consultant' });
    // The consultant's answer is shown as the Register's status chips, the old one first.
    expect(within(approved).getAllByRole('img').map((chip) => chip.getAttribute('aria-label'))).toEqual(['C', 'B']);
    expect(within(approved).getByText('changed to')).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Became overdue' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Became overdue (1)' }));
    expect(within(screen.getByRole('table', { name: 'Became overdue' })).getByText('3 days overdue')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Planned date changed (240)' }));
    expect(screen.getByText('1 Dec 2026 → –')).toBeTruthy();
    expect(screen.getByText('The first 1 of 240 are shown.')).toBeTruthy();
  });

  it('opens a row in the register and asks again for another period', async () => {
    const api = setup();
    fireEvent.click(await screen.findByRole('radio', { name: '7 days' }));
    await waitFor(() => expect(api.getUpdates).toHaveBeenCalledWith(project.id, { logType: 'SD', period: 'WEEK' }));
    fireEvent.click(await screen.findByText('Title SD-1'));
    await waitFor(() => expect(currentPath()).toBe('/submittals'));
    expect(Object.fromEntries(currentSearch())).toEqual({ project: project.id, logType: 'SD', open: 'SD-1' });
  });

  it('says where in the Excel a mistake is and what to do', async () => {
    setup();
    await openFix();
    const table = await screen.findByRole('table', { name: 'Answered, but no Date Returned' });
    expect(within(table).getByText('41')).toBeTruthy();
    expect(screen.getByText(/^1 row has something to put right/)).toBeTruthy();
    expect(screen.getByText(/^Fill in the Date Returned/)).toBeTruthy();
  });

  it('proposes look-alike names; only an administrator can count them as one', async () => {
    setup();
    await openFix();
    expect((await screen.findByRole('list', { name: /may be the same$/ })).textContent).toContain('Al Nsar (1 row) / Al Nasr (12 rows)');
    expect(screen.queryByRole('button', { name: /^Count as one/ })).toBeNull();
    cleanup();

    const api = setup({}, ['submittals:read', 'kpis:read', 'subcontractors:merge']);
    await openFix();
    fireEvent.click(await screen.findByRole('button', { name: 'Count as one: Al Nsar as Al Nasr' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Reason/ }), { target: { value: ' ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Count as one' }));
    expect(within(dialog).getByText('Write a reason.')).toBeTruthy();
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Reason/ }), { target: { value: 'Same firm' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Count as one' }));
    await waitFor(() => expect(api.mergeSubcontractors).toHaveBeenCalledWith({ from: 'Al Nsar', into: 'Al Nasr', reason: 'Same firm' }));
    expect(await within(dialog).findByText('The names could not be joined. Try again.')).toBeTruthy();
  });

  it('says so when nothing changed, the log is empty or no mistake was found', async () => {
    setup({ updates: { ...updates, groups: [] }, checks: { ...checks, rows: 0, groups: [], lookAlikes: [] } });
    expect(await screen.findByText('Nothing changed in this period.')).toBeTruthy();
    await openFix();
    expect(await screen.findByText('No mistakes found in this log.')).toBeTruthy();
    cleanup();
    setup({ updates: { ...updates, lastFile: null, groups: [] } });
    expect(await screen.findByText('This log is empty.')).toBeTruthy();
  });
});
