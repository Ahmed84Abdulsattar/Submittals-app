import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Permission, SubcontractorDirectoryEntry, SubcontractorMerge } from '@innovo/contracts';
import { ApiError, type ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { renderScreen } from '@/shared/filters/test-utils';
import { MergeThisName, MergedNames } from './merged-names';

vi.mock('next/navigation', () => navigationMock('/subcontractors'));
beforeEach(() => resetUrl());
afterEach(cleanup);

const ADMIN: readonly Permission[] = ['kpis:read', 'subcontractors:merge'];
const merge: SubcontractorMerge = {
  id: 'm1',
  from: { key: 'gulfstl', name: 'Gulf Stl' },
  into: { key: 'gulfsteel', name: 'Gulf Steel' },
  reason: 'Same trade licence',
  mergedBy: { id: 'u1', name: 'Sara Admin' },
  mergedAt: '2026-12-15T08:00:00.000Z',
};
const firm = (key: string, name: string): SubcontractorDirectoryEntry => ({
  key, name, total: 3, approved: 1, underReview: 1, reviseOrRejected: 1, overdue: 0, approvalRate: 1 / 3, aliases: [name], projectCount: 1,
});

function setup(overrides: Partial<ApiClient> = {}, permissions = ADMIN, ui = <MergedNames />) {
  const listSubcontractorMerges = vi.fn(() => Promise.resolve({ items: [merge] }));
  // Each log names its own firms: a name can be in one log only.
  const listSubcontractors = vi.fn(({ logType }: { logType: string }) =>
    Promise.resolve({ items: logType === 'SD' ? [firm('beta', 'Beta'), firm('(none)', '(none)')] : [firm('beta', 'Beta'), firm('betacon', 'Beta Con')] }),
  );
  const mergeSubcontractors = vi.fn(() => Promise.resolve(merge));
  const undoSubcontractorMerge = vi.fn(() => Promise.resolve());
  renderScreen(ui, { listSubcontractorMerges, listSubcontractors, mergeSubcontractors, undoSubcontractorMerge, ...overrides }, permissions);
  return { listSubcontractorMerges, listSubcontractors, mergeSubcontractors, undoSubcontractorMerge };
}

async function choose(label: string, name: string) {
  const box = await screen.findByRole('combobox', { name: new RegExp(`^${label}`) });
  await waitFor(() => expect((box as HTMLInputElement).disabled).toBe(false));
  fireEvent.click(box);
  fireEvent.click(await screen.findByRole('option', { name }));
}
const writeReason = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: /^Reason/ }), { target: { value } });
const openList = async () => fireEvent.click(await screen.findByRole('button', { name: 'Merged names' }));

describe('Merged subcontractor names (ADR-0015 A2)', () => {
  it('is not there for other users', async () => {
    const { listSubcontractorMerges } = setup({}, ['kpis:read']);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Merged names' })).toBeNull());
    expect(listSubcontractorMerges).not.toHaveBeenCalled();
  });

  it('lists the merges in force with the reason, who and when, once opened', async () => {
    const { listSubcontractorMerges } = setup();
    const toggle = await screen.findByRole('button', { name: 'Merged names' });
    expect(listSubcontractorMerges).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    const item = within(await screen.findByRole('list', { name: 'Merged names' })).getByRole('listitem');
    expect(item.textContent).toContain('Gulf Stl counts as Gulf Steel');
    expect(item.textContent).toContain('Same trade licence · Sara Admin');
  });

  it('lists ten merges, then all of them', async () => {
    const items = Array.from({ length: 11 }, (_, i) => ({ ...merge, id: `m${i}`, from: { key: `firm${i}`, name: `Firm ${i}` } }));
    setup({ listSubcontractorMerges: () => Promise.resolve({ items }) });
    await openList();
    const list = await screen.findByRole('list', { name: 'Merged names' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 11' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(11);
  });

  it('merges two names of any log after saying what will change; the drawer stays open with the new pair listed', async () => {
    const betaMerge: SubcontractorMerge = { ...merge, id: 'm2', from: { key: 'betacon', name: 'Beta Con' }, into: { key: 'beta', name: 'Beta' }, reason: 'Same firm' };
    let merged = false;
    const mergeSubcontractors = vi.fn<ApiClient['mergeSubcontractors']>(() => {
      merged = true;
      return Promise.resolve(betaMerge);
    });
    const { listSubcontractors } = setup({
      mergeSubcontractors,
      listSubcontractorMerges: () => Promise.resolve({ items: merged ? [betaMerge, merge] : [merge] }),
    });
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Merge two names' }));
    const submit = await screen.findByRole('button', { name: 'Merge names' });
    await choose('Name to merge', 'Beta Con');
    expect(listSubcontractors).toHaveBeenCalledTimes(3);
    fireEvent.click(submit);
    expect(screen.getByRole('alert').textContent).toBe('Choose the two names.');
    expect(screen.getByText('Write a reason.')).toBeTruthy();
    await choose('Counts as', 'Beta');
    expect(screen.getByText('Every submittal of "Beta Con" will count under "Beta", in all projects and logs.')).toBeTruthy();
    writeReason(' Same firm ');
    clickTwice(submit);
    await waitFor(() => expect(mergeSubcontractors).toHaveBeenCalledWith({ from: 'Beta Con', into: 'Beta', reason: 'Same firm' }));
    // The merge form closes; the Merged names drawer it was opened from stays, with the list.
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Merge two names of one subcontractor' })).toBeNull());
    const drawer = screen.getByRole('dialog', { name: 'Merged names' });
    const list = within(drawer).getByRole('list', { name: 'Merged names' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')[0]?.textContent).toContain('Beta Con counts as Beta'));
    expect(mergeSubcontractors).toHaveBeenCalledTimes(1);
  });

  it('keeps the form open with the reason the server gives when the merge is refused', async () => {
    const detail = '"Beta Con" is already merged into "Beta". Undo that merge first.';
    const problem = { type: 'about:blank', title: 'Conflict', status: 409, code: 'CONFLICT' as const, detail };
    setup({ mergeSubcontractors: () => Promise.reject(new ApiError(409, '/subcontractor-merges', problem)) });
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'Merge two names' }));
    await choose('Name to merge', 'Beta Con');
    await choose('Counts as', 'Beta');
    writeReason('Same firm');
    fireEvent.click(screen.getByRole('button', { name: 'Merge names' }));
    expect((await screen.findByRole('alert')).textContent).toContain(detail);
  });

  it('undoes a merge with a reason', async () => {
    const { undoSubcontractorMerge } = setup();
    await openList();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo: Gulf Stl counts as Gulf Steel' }));
    const confirm = await screen.findByRole('button', { name: 'Undo merge' });
    fireEvent.click(confirm);
    expect(screen.getByText('Write a reason.')).toBeTruthy();
    expect(undoSubcontractorMerge).not.toHaveBeenCalled();
    writeReason('Two firms after all');
    fireEvent.click(confirm);
    await waitFor(() => expect(undoSubcontractorMerge).toHaveBeenCalledWith('m1', 'Two firms after all'));
  });

  it('starts from the subcontractor of the page', async () => {
    setup({}, ADMIN, <MergeThisName subcontractorKey="betacon" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Merge with another name' }));
    await waitFor(() => expect(screen.getByRole('combobox', { name: /^Name to merge/ })).toHaveProperty('value', 'Beta Con'));
  });
});
