import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickProject } from '@/shared/filters/test-pick-project';
import { ReviewPage } from './review-page';
import { ReviewRows } from './components/review-rows';
import { optimisticCounts, visibleRows } from './lib/triage';
import { stepCursor } from './hooks/use-triage-keys';
import { renderFiles, reviewPage, reviewRow, spy } from './test-utils';

vi.mock('next/navigation', () => ({ usePathname: () => '/import/review', useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
afterEach(cleanup);

const rows = () => [
  reviewRow(),
  reviewRow({ id: 'rr2', rowNumber: 15, ref: 'SD-ARC-002', rev: '1', missing: ['Submitted date'] }),
];

const press = (key: string) => act(() => void fireEvent.keyDown(document.body, { key }));
const table = () => screen.getByRole('table', { name: 'Rows held for review' });
const bodyRows = () => within(table()).queryAllByRole('row').filter((r) => within(r).queryByRole('checkbox', { name: /^Select row/ }));
const dismissToast = () => fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));

function renderQueue() {
  const decideReviewRows = spy({ updated: 1 });
  renderFiles(<ReviewRows fileId="f1" />, { listFileReviewRows: () => Promise.resolve(reviewPage(rows())), decideReviewRows });
  return { decideReviewRows };
}

describe('Rows to review: triage queue', () => {
  it('groups rows by what is missing and shows sheet!row, Ref, Rev and the missing fields as tags', async () => {
    renderQueue();
    expect(await screen.findByText('SD-ARC-001')).toBeTruthy();
    expect(screen.getByText('Shop Drawings!14')).toBeTruthy();
    expect(screen.getByText('Missing Rev, Category · 1 row')).toBeTruthy();
    expect(screen.getByText('Missing Submitted date · 1 row')).toBeTruthy();
    expect(screen.getByText('Category')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'To review (2)' })).toBeTruthy();
  });

  it('shows the bulk bar only after a selection', async () => {
    renderQueue();
    await screen.findByText('SD-ARC-001');
    expect(screen.queryByRole('region', { name: 'Selection' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select row 15, SD-ARC-002' }));
    const bar = screen.getByRole('region', { name: 'Selection' });
    expect(within(bar).getByText('1 selected')).toBeTruthy();
    fireEvent.click(within(bar).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selection' })).toBeNull());
  });

  it('j then a accepts the first row at once; Undo puts it back and nothing is sent', async () => {
    const { decideReviewRows } = renderQueue();
    await screen.findByText('SD-ARC-001');
    press('j');
    press('a');
    expect(screen.queryByText('SD-ARC-001')).toBeNull();
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'To review (1)' })).toBeTruthy();
    expect(screen.getByText('Accepted Shop Drawings!14')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('SD-ARC-001')).toBeTruthy();
    expect(decideReviewRows).not.toHaveBeenCalled();
  });

  it('sends the decision when the toast closes', async () => {
    const { decideReviewRows } = renderQueue();
    await screen.findByText('SD-ARC-001');
    fireEvent.click(screen.getByRole('button', { name: 'Reject row 15, SD-ARC-002' }));
    expect(screen.getByText('Rejected Shop Drawings!15')).toBeTruthy();
    expect(decideReviewRows).not.toHaveBeenCalled();
    dismissToast();
    await waitFor(() => expect(decideReviewRows).toHaveBeenCalledWith({ decision: 'REJECTED', ids: ['rr2'] }));
  });

  it('j / k move the cursor and x selects the row under it', async () => {
    renderQueue();
    await screen.findByText('SD-ARC-001');
    press('j');
    press('j');
    press('x');
    expect((screen.getByRole('checkbox', { name: 'Select row 15, SD-ARC-002' }) as HTMLInputElement).checked).toBe(true);
    press('k');
    press('x');
    expect(within(screen.getByRole('region', { name: 'Selection' })).getByText('2 selected')).toBeTruthy();
  });

  it('accepts a whole group from its header and rejects the selection from the bar', async () => {
    const { decideReviewRows } = renderQueue();
    await screen.findByText('SD-ARC-001');
    fireEvent.click(screen.getByRole('button', { name: 'Accept group: every row missing Submitted date' }));
    expect(screen.getByText('Accepted Shop Drawings!15')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select row 14, SD-ARC-001' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Selection' })).getByRole('button', { name: 'Reject' }));
    expect(screen.getByText('No rows to review · every row was read')).toBeTruthy();
    screen.getAllByRole('button', { name: 'Dismiss notification' }).forEach((b) => fireEvent.click(b));
    await waitFor(() => expect(decideReviewRows).toHaveBeenCalledWith({ decision: 'ACCEPTED', ids: ['rr2'] }));
    expect(decideReviewRows).toHaveBeenCalledWith({ decision: 'REJECTED', ids: ['rr1'] });
  });

  it('sends waiting decisions at once when the page is left', async () => {
    const { decideReviewRows } = renderQueue();
    await screen.findByText('SD-ARC-001');
    press('j');
    press('a');
    expect(decideReviewRows).not.toHaveBeenCalled();
    cleanup();
    await waitFor(() => expect(decideReviewRows).toHaveBeenCalledWith({ decision: 'ACCEPTED', ids: ['rr1'] }));
  });

  it('shows who decided a row and when, on the Accepted tab', async () => {
    const listFileReviewRows = vi.fn((_id: string, q?: { decision?: string[] }) =>
      Promise.resolve(
        q?.decision?.[0] === 'ACCEPTED'
          ? reviewPage([reviewRow({ decision: 'ACCEPTED', decidedBy: { id: 'u1', name: 'Amira Admin' }, decidedAt: '2026-11-17T10:00:00.000Z' })], 0)
          : reviewPage(rows()),
      ),
    );
    renderFiles(<ReviewRows fileId="f1" />, { listFileReviewRows });
    fireEvent.click(await screen.findByRole('radio', { name: 'Accepted (1)' }));
    expect(await screen.findByText('Amira Admin, 17 Nov 2026 · 14:00')).toBeTruthy();
  });

  it('is one line with a check when nothing waits, and shows an error with a retry', async () => {
    renderFiles(<ReviewRows fileId="f1" />);
    expect(await screen.findByText('No rows to review · every row was read')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    cleanup();
    renderFiles(<ReviewRows fileId="f1" />, { listFileReviewRows: () => Promise.reject(new Error('down')) });
    expect(await screen.findByText('The rows to review could not be loaded')).toBeTruthy();
  });
});

describe('triage helpers', () => {
  it('moves the cursor within the list, starting at the first row', () => {
    expect(stepCursor(['a', 'b'], null, 1)).toBe('a');
    expect(stepCursor(['a', 'b'], 'a', 1)).toBe('b');
    expect(stepCursor(['a', 'b'], 'b', 1)).toBe('b');
    expect(stepCursor(['a', 'b'], 'a', -1)).toBe('a');
    expect(stepCursor([], null, 1)).toBeNull();
  });

  it('keeps groups together and moves undecided counts to their tab until the server answers', () => {
    const list = [reviewRow(), reviewRow({ id: 'rr2', missing: ['Rev'] }), reviewRow({ id: 'rr3' })];
    expect(visibleRows(list, new Map()).map((r) => r.id)).toEqual(['rr1', 'rr3', 'rr2']);
    const hidden = new Map([['rr1', 'ACCEPTED' as const]]);
    expect(optimisticCounts({ pending: 3, accepted: 0, rejected: 0 }, list, hidden)).toEqual({ pending: 2, accepted: 1, rejected: 0 });
    const answered = [reviewRow({ decision: 'ACCEPTED' })];
    expect(optimisticCounts({ pending: 2, accepted: 1, rejected: 0 }, answered, hidden)).toEqual({ pending: 2, accepted: 1, rejected: 0 });
  });
});

describe('Rows to review page (all files)', () => {
  it('lists rows of every file with a link to the project file', async () => {
    renderFiles(<ReviewPage />, { listReviewRows: () => Promise.resolve(reviewPage(rows())) });
    expect(await screen.findByRole('heading', { name: 'Rows to review' })).toBeTruthy();
    expect((await screen.findAllByRole('link', { name: 'i128' }))[0]?.getAttribute('href')).toBe('/import/files/f1');
    expect(screen.getAllByText(/not counted until you accept them/)).toHaveLength(1);
  });

  it('shows the trail Import and sync > Rows to review, back to the page that lists them', async () => {
    renderFiles(<ReviewPage />, { listReviewRows: () => Promise.resolve(reviewPage(rows())) });
    const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Import and sync' }).getAttribute('href')).toBe('/import');
    expect(within(trail).getByText('Rows to review').getAttribute('aria-current')).toBe('page');
  });

  it('narrows the queue to one project and back, starting at its first page', async () => {
    const listReviewRows = vi.fn((q?: { projectId?: string }) => Promise.resolve(q?.projectId === undefined ? { ...reviewPage(rows()), total: 40, totalPages: 2 } : reviewPage([reviewRow()])));
    renderFiles(<ReviewPage />, { listReviewRows });
    await screen.findByText('SD-ARC-002');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(listReviewRows).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
    await pickProject('p1');
    await waitFor(() => expect(listReviewRows).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'p1', page: 1 })));
    await waitFor(() => expect(screen.queryByText('SD-ARC-002')).toBeNull());
    await pickProject('');
    expect(await screen.findByText('SD-ARC-002')).toBeTruthy();
  });

  it('is for administrators only', async () => {
    renderFiles(<ReviewPage />, {}, 'ENGINEER');
    const state = await screen.findByTestId('no-access');
    expect(within(state).getByRole('heading', { name: 'Only administrators see the uploaded files' })).toBeTruthy();
    expect(within(state).getByRole('link', { name: 'Go to the dashboard' })).toBeTruthy();
  });
});
