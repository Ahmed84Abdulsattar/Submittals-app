import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { hubMessages } from './hub-messages';
import { ADMIN, attention, fileSummary, renderImport } from './test-utils';

vi.mock('next/navigation', () => ({
  usePathname: () => '/import',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

afterEach(cleanup);

const refused = fileSummary({
  id: 'f9',
  fileName: 'i128 MS Log.xlsx',
  logType: 'MS',
  status: 'REFUSED',
  uploadedAt: '2026-11-20T07:30:00.000Z',
  refusedReason: 'Project Code ixxx is the template placeholder.',
});

const september: MonthAwaitingClose = {
  project: { id: 'p1', code: 'i128', name: 'Project i128' },
  month: '2026-09',
  logTypes: ['SD', 'MS'],
  autoFreezeOn: '2026-10-06',
};

describe('Needs your attention: the notices that used to come by e-mail (D62)', () => {
  it('lists a log that could not be read: project, log, when, why and a link to the file', async () => {
    renderImport(ADMIN, {
      getImportAttention: () => Promise.resolve(attention({ failedSyncs: 1, failedFiles: [refused] })),
    });
    const section = await screen.findByRole('region', { name: '1 log could not be read' });
    expect(within(section).getByText(/i128 · Materials · Tried 20 Nov 2026/)).toBeTruthy();
    expect(within(section).getByText('Project Code ixxx is the template placeholder.')).toBeTruthy();
    const link = within(section).getByRole('link', { name: 'i128 MS Log.xlsx' });
    expect(link.getAttribute('href')).toBe('/import/files/f9');
    expect(screen.queryByText('All clear')).toBeNull();
  });

  it('leads to the rest when more files wait or failed than are listed', async () => {
    const waitingFiles = ['w1', 'w2', 'w3', 'w4', 'w5'].map((id) => fileSummary({ id, fileName: `${id}.xlsx`, status: 'WAITING' }));
    renderImport(ADMIN, {
      getImportAttention: () => Promise.resolve(attention({ waitingSyncs: 12, waitingFiles, failedSyncs: 6, failedFiles: [refused] })),
    });
    const waiting = await screen.findByRole('region', { name: '12 files are waiting for you' });
    expect(within(waiting).getByRole('link', { name: 'All 12 waiting files' }).getAttribute('href')).toBe('/import/files?status=WAITING');
    // No number: the page it opens lists older refused files too.
    const failed = screen.getByRole('region', { name: '6 logs could not be read' });
    expect(within(failed).getByRole('link', { name: 'All refused files' }).getAttribute('href')).toBe('/import/files?status=REFUSED');
  });

  it('lists a SharePoint file without a project: name, folder, when and why, and what to do', async () => {
    const file = { id: 'u1', fileName: 'New tower.xlsx', path: '/Submittals/SD/New tower.xlsx', logType: 'SD' as const, reason: 'The Project Code cell (C4) is empty.', uploadedAt: '2026-11-20T07:30:00.000Z' };
    renderImport(ADMIN, { getImportAttention: () => Promise.resolve(attention({ unmatchedCount: 1, unmatchedFiles: [file] })) });
    const section = await screen.findByRole('region', { name: '1 file without a project' });
    expect(within(section).getByText(/New tower\.xlsx/)).toBeTruthy();
    expect(within(section).getByText(/^\/Submittals\/SD · Tried 20 Nov 2026/)).toBeTruthy();
    expect(within(section).getByText('The Project Code cell (C4) is empty.')).toBeTruthy();
    expect(within(section).getByText(hubMessages.unmatched.hint)).toBeTruthy();
    expect(screen.queryByText('All clear')).toBeNull();
  });

  it('deletes a file without a project after a question that says it can come back', async () => {
    const file = { id: 'u1', fileName: 'New tower.xlsx', path: '/SD/New tower.xlsx', logType: 'SD' as const, reason: 'No code.', uploadedAt: '2026-11-20T07:30:00.000Z' };
    let there = true;
    const runFileAction = vi
      .fn()
      .mockRejectedValueOnce(new Error('down'))
      .mockImplementation(() => {
        there = false;
        return Promise.resolve({ action: 'DELETE', file: null, nowInUse: null });
      });
    renderImport(ADMIN, {
      getImportAttention: () => Promise.resolve(attention(there ? { unmatchedCount: 1, unmatchedFiles: [file] } : {})),
      runFileAction,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete New tower.xlsx' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this file?' });
    expect(within(dialog).getByText(hubMessages.unmatched.comesBack)).toBeTruthy();
    expect(runFileAction).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete file' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(hubMessages.unmatched.failed);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete file' }));
    expect(await screen.findByText('All clear')).toBeTruthy();
    expect(runFileAction).toHaveBeenLastCalledWith('u1', 'DELETE');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('File deleted')).toBeTruthy();
  });

  it('closes the question when another administrator deleted the file first (404 counts as deleted)', async () => {
    const file = { id: 'u1', fileName: 'New tower.xlsx', path: '/SD/New tower.xlsx', logType: 'SD' as const, reason: 'No code.', uploadedAt: '2026-11-20T07:30:00.000Z' };
    let there = true;
    const runFileAction = vi.fn(() => {
      there = false;
      return Promise.reject(new ApiError(404, '/files/u1'));
    });
    renderImport(ADMIN, {
      getImportAttention: () => Promise.resolve(attention(there ? { unmatchedCount: 1, unmatchedFiles: [file] } : {})),
      runFileAction,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete New tower.xlsx' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Delete this file?' })).getByRole('button', { name: 'Delete file' }));
    expect(await screen.findByText('All clear')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('counts the files without a project that are not listed, and shows nothing when there are none', async () => {
    const files = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, fileName: `${id}.xlsx`, path: `/SD/${id}.xlsx`, logType: 'SD' as const, reason: 'Not a log.', uploadedAt: '2026-11-20T07:30:00.000Z' }));
    renderImport(ADMIN, { getImportAttention: () => Promise.resolve(attention({ unmatchedCount: 7, unmatchedFiles: files })) });
    const section = await screen.findByRole('region', { name: '7 files without a project' });
    expect(within(section).getByText('and 2 more')).toBeTruthy();
    cleanup();
    renderImport(ADMIN, { getImportAttention: () => Promise.resolve(attention({ unmatchedCount: 0, unmatchedFiles: [] })) });
    expect(await screen.findByText('All clear')).toBeTruthy();
    expect(screen.queryByRole('region', { name: /without a project/ })).toBeNull();
  });

  it('has no such link when every file is listed', async () => {
    renderImport(ADMIN, {
      getImportAttention: () => Promise.resolve(attention({ waitingSyncs: 1, waitingFiles: [fileSummary({ status: 'WAITING' })], failedSyncs: 1, failedFiles: [refused] })),
    });
    await screen.findByRole('region', { name: '1 file is waiting for you' });
    expect(screen.queryByRole('link', { name: /waiting files|refused files/ })).toBeNull();
  });

  it('lists the ended months not closed yet, each a link to Month-end on that project and month', async () => {
    const october: MonthAwaitingClose = { project: { id: 'p2', code: 'i125', name: 'Marina' }, month: '2026-10', logTypes: ['AB'], autoFreezeOn: null };
    renderImport(ADMIN, { listMonthsAwaitingClose: () => Promise.resolve({ items: [october, september] }) });
    const section = await screen.findByRole('region', { name: '2 ended months are not closed' });
    const links = within(section).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual([
      'Close October 2026 for i125, As Built',
      'Close September 2026 for i128, Shop Drawings, Materials',
    ]);
    expect(links[1]?.getAttribute('href')).toBe('/month-end?project=p1&month=2026-09');
    expect(screen.queryByText('All clear')).toBeNull();
  });

  it('shows the newest five open months and one link to all of them', async () => {
    const items = ['09', '08', '07', '06', '05', '04', '03'].map((mm) => ({ ...september, month: `2026-${mm}` }));
    renderImport(ADMIN, { listMonthsAwaitingClose: () => Promise.resolve({ items }) });
    const section = await screen.findByRole('region', { name: '7 ended months are not closed' });
    expect(within(section).getAllByRole('link')).toHaveLength(6);
    expect(within(section).getByRole('link', { name: 'All 7 open months' }).getAttribute('href')).toBe('/month-end');
  });

  it('is all clear only when nothing failed, waits, needs review or awaits closing', async () => {
    renderImport(ADMIN);
    expect(await screen.findByText('All clear')).toBeTruthy();
    expect(screen.getByText(hubMessages.attention.allClearHint)).toBeTruthy();
  });

  it('does not ask for the months without snapshot:close, and offers a retry when they fail', async () => {
    const listMonthsAwaitingClose = vi.fn(() => Promise.resolve({ items: [september] }));
    renderImport(ADMIN.filter((p) => p !== 'snapshot:close'), { listMonthsAwaitingClose });
    expect(await screen.findByText('All clear')).toBeTruthy();
    expect(listMonthsAwaitingClose).not.toHaveBeenCalled();
    cleanup();

    // The query client retries once on its own: two failures reach the screen.
    let calls = 0;
    const flaky = () => (++calls <= 2 ? Promise.reject(new Error('down')) : Promise.resolve({ items: [september] }));
    renderImport(ADMIN, { listMonthsAwaitingClose: flaky });
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 }));
    expect(await screen.findByRole('region', { name: '1 ended month is not closed' })).toBeTruthy();
  });

  it('never promises an e-mail', () => {
    expect(JSON.stringify(hubMessages)).not.toMatch(/e-?mail/i);
  });
});
