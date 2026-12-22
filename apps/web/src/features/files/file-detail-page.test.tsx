import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { FileAction, FileActionResult, FileDetail } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { problem } from '@/shared/session/test-utils';
import { FileDetailPage } from './file-detail-page';
import { fileDetail, fileSummary, preview, renderFiles, spy } from './test-utils';

const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/import/files/f1', useRouter: () => ({ replace: vi.fn(), push }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
});

const result = (action: FileAction): FileActionResult => ({ action, file: fileSummary(), nowInUse: null });

function render(methods = {}, role: 'ADMIN' | 'ENGINEER' = 'ADMIN') {
  return renderFiles(<FileDetailPage fileId="f1" />, { getFile: () => Promise.resolve(fileDetail()), ...methods }, role);
}

describe('File detail', () => {
  it('summarises what the file did and lists its import history', async () => {
    render();
    expect(await screen.findByRole('heading', { name: 'i128 SD Log.xlsx' })).toBeTruthy();
    expect(screen.getByText('What this file did')).toBeTruthy();
    expect(screen.getByText('Rows skipped (no Submittal Ref. No.)')).toBeTruthy();
    expect(screen.getByText('Import history')).toBeTruthy();
    expect(screen.getByText('Imported')).toBeTruthy();
    const history = screen.getByRole('list', { name: 'Every time this file was read' });
    expect(within(history).getByText(/Uploaded/)).toBeTruthy();
  });

  it('says whether the file agrees with its own Excel Dashboard, with both values where it does not (ADR-0027)', async () => {
    const same = { figure: 'approved', excel: 13, app: 13, agrees: true } as const;
    const total = { figure: 'total', excel: 34, app: 31, agrees: false } as const;
    const show = (o: Partial<FileDetail>) => render({ getFile: () => Promise.resolve(fileDetail(o)) });
    show({ dashboardCheck: { result: 'DIFFERS', figures: [total, same] }, rowsToReview: 3 });
    expect((await screen.findByTestId('excel-check-result')).textContent).toBe('Differs from the Excel Dashboard');
    const table = screen.getByRole('table', { name: 'Figures that differ, in Excel and in the app' });
    expect(within(table).getAllByRole('row').map((r) => r.textContent)).toEqual(['FigureExcelApp', 'Total3431']);
    expect(screen.getByText(/3 rows of this file wait for review/)).toBeTruthy();
    cleanup();
    show({ dashboardCheck: { result: 'AGREES', figures: [same] } });
    expect((await screen.findByTestId('excel-check-result')).textContent).toBe('Agrees with the Excel Dashboard');
    cleanup();
    show({ dashboardCheck: { result: 'NOT_SAVED', figures: [{ ...same, excel: null, agrees: null }] } });
    expect((await screen.findByTestId('excel-check-result')).textContent).toBe('Dashboard figures not saved by Excel');
    cleanup();
    show({ dashboardCheck: null });
    await screen.findByText('What this file did');
    expect(screen.queryByTestId('excel-check-result')).toBeNull();
  });

  it('lists the ten newest imports and the older ones on request', async () => {
    const [first] = fileDetail().history;
    const history = Array.from({ length: 12 }, (_, i) => ({ ...first, runId: `r${i}`, at: `2026-11-${10 + i}T09:15:00.000Z` })) as FileDetail['history'];
    render({ getFile: () => Promise.resolve(fileDetail({ history })) });
    const list = await screen.findByRole('list', { name: 'Every time this file was read' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    expect(within(list).getAllByRole('listitem')[0]?.textContent).toContain('21 Nov 2026');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 12' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(12);
  });

  it('heads the page with a title block and the lifecycle track, the current node lit', async () => {
    render();
    expect(await screen.findByRole('heading', { level: 1, name: 'i128 SD Log.xlsx' })).toBeTruthy();
    const block = screen.getByLabelText('About this file');
    expect(within(block).getByText('Excel last saved')).toBeTruthy();
    expect(within(block).getByText('15 Nov 2026 · 12:00')).toBeTruthy();
    const track = screen.getByRole('list', { name: 'File lifecycle' });
    const nodes = within(track).getAllByRole('listitem');
    expect(nodes.map((n) => n.textContent?.replace(/\d.*$/, ''))).toEqual(['Uploaded', 'Read', 'In use', 'Replaced / Undone']);
    expect(nodes[2]?.getAttribute('aria-current')).toBe('step');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Import and sync', '/import'],
      ['Files', '/import/files'],
    ]);
    expect(within(trail).getByText('i128 SD Log.xlsx').getAttribute('aria-current')).toBe('page');
  });

  it('names an As Built file’s log in the title block (D41)', async () => {
    render({ getFile: () => Promise.resolve(fileDetail({ fileName: 'i128 AB Log.xlsx', logType: 'AB' })) });
    await screen.findByRole('heading', { level: 1, name: 'i128 AB Log.xlsx' });
    expect(within(screen.getByLabelText('About this file')).getByText('As Built')).toBeTruthy();
  });

  it('offers only the actions the file allows', async () => {
    render();
    await screen.findByRole('button', { name: 'Undo import' });
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Use this file again' })).toBeNull();
  });

  it('offers Use this file again for a replaced file', async () => {
    render({ getFile: () => Promise.resolve(fileDetail({ status: 'REPLACED', allowed: { undo: false, reuse: true, delete: true } })) });
    expect(await screen.findByRole('button', { name: 'Use this file again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo import' })).toBeNull();
  });

  it('shows the reason a file was refused', async () => {
    render({ getFile: () => Promise.resolve(fileDetail({ status: 'REFUSED', refusedReason: 'The Project Code cell is empty.', allowed: { undo: false, reuse: false, delete: true } })) });
    const card = (await screen.findByText('This file was refused')).closest('[role="alert"]') as HTMLElement;
    expect(card.getAttribute('data-tone')).toBe('danger');
    expect(within(card).getByText('The Project Code cell is empty.')).toBeTruthy();
    expect(within(card).getByText(/Correct the file and upload it again, or delete it/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo import' })).toBeNull();
  });

  it('shows a not-found message once the file is gone', async () => {
    render({ getFile: () => Promise.reject(problem(404, 'NOT_FOUND')) });
    expect(await screen.findByText('This file no longer exists')).toBeTruthy();
  });

  it('is for administrators only', async () => {
    render({}, 'ENGINEER');
    const state = await screen.findByTestId('no-access');
    expect(within(state).getByRole('heading', { name: 'Only administrators see the uploaded files' })).toBeTruthy();
    expect(within(state).getByRole('link', { name: 'Go to the dashboard' })).toBeTruthy();
  });
});

describe('Confirm dialogs state the exact consequence', () => {
  it('undo: says the previous file will be used again, then undoes', async () => {
    const previewFileAction = spy(preview());
    const runFileAction = spy(result('UNDO'));
    render({ previewFileAction, runFileAction });
    fireEvent.click(await screen.findByRole('button', { name: 'Undo import' }));
    const dialog = await screen.findByRole('dialog', { name: 'Undo this import?' });
    expect(await within(dialog).findByText('The previous file i128 SD Log v1.xlsx will be used again.')).toBeTruthy();
    expect(within(dialog).getByText('12 submittals leave the dashboard and register.')).toBeTruthy();
    expect(previewFileAction).toHaveBeenCalledWith('f1', 'UNDO');
    expect(runFileAction).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Undo import' }));
    await waitFor(() => expect(runFileAction).toHaveBeenCalledWith('f1', 'UNDO'));
  });

  it('undo with no earlier file: says the log will have no submittals, never a silent empty dashboard', async () => {
    const empty = preview({
      consequence: 'Project i125 will have no Material submittals until you upload a file.',
      willUse: null,
      logBecomesEmpty: true,
    });
    render({ previewFileAction: spy(empty) });
    fireEvent.click(await screen.findByRole('button', { name: 'Undo import' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Project i125 will have no Material submittals until you upload a file.')).toBeTruthy();
    expect(within(dialog).getByText(/will show no submittals for this log until a file is uploaded/)).toBeTruthy();
  });

  it('delete: warns it is permanent, then deletes and leaves the page', async () => {
    const del = preview({ action: 'DELETE', consequence: 'i128 SD Log.xlsx and its submittals will be removed.', permanent: true, submittalsAffected: 71, commentsAffected: 3, correctionsAffected: 1, attachmentsAffected: 2 });
    const runFileAction = spy({ action: 'DELETE', file: null, nowInUse: null });
    render({ previewFileAction: spy(del), runFileAction });
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this file for good?' });
    expect(await within(dialog).findByText(/This cannot be undone/)).toBeTruthy();
    expect(within(dialog).getByText('71 submittals, 3 comments, 1 correction and 2 attachments will be removed.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete file' }));
    await waitFor(() => expect(runFileAction).toHaveBeenCalledWith('f1', 'DELETE'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/import/files'));
  });

  it('use again: says its rows come back', async () => {
    const again = preview({ action: 'REUSE', consequence: 'i128 SD Log.xlsx will be used again.', submittalsAffected: 9 });
    render({
      getFile: () => Promise.resolve(fileDetail({ status: 'UNDONE', allowed: { undo: false, reuse: true, delete: true } })),
      previewFileAction: spy(again),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Use this file again' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('9 submittals come back to the dashboard and register.')).toBeTruthy();
  });

  it('cannot be confirmed when the server says it is not allowed', async () => {
    render({ previewFileAction: spy(preview({ allowed: false, reason: 'Another file was imported after this one.', consequence: 'Nothing will change.' })) });
    fireEvent.click(await screen.findByRole('button', { name: 'Undo import' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Another file was imported after this one.')).toBeTruthy();
    expect((within(dialog).getByRole('button', { name: 'Undo import' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('changes nothing when the preview fails, and can be cancelled', async () => {
    const runFileAction = spy(result('UNDO'));
    render({ previewFileAction: vi.fn().mockRejectedValue(new Error('down')), runFileAction });
    fireEvent.click(await screen.findByRole('button', { name: 'Undo import' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/nothing was changed/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(runFileAction).not.toHaveBeenCalled();
  });

  it('says so when the action fails', async () => {
    render({ previewFileAction: spy(preview()), runFileAction: vi.fn().mockRejectedValue(problem(409, 'CONFLICT')) });
    fireEvent.click(await screen.findByRole('button', { name: 'Undo import' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByText(/will be used again/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Undo import' }));
    expect(await within(dialog).findByText('The import could not be undone.')).toBeTruthy();
  });
});

describe('Waiting file', () => {
  const waiting = () =>
    fileDetail({ status: 'WAITING', origin: 'SHAREPOINT', holds: [{ code: 'MANY_ROWS_REMOVED', message: 'Many submittals would be removed.', legacyRowsToRetire: null }], allowed: { undo: false, reuse: false, delete: true } });

  it('shows why it waits and confirms through its latest run', async () => {
    const confirmSyncRun = spy({});
    render({ getFile: () => Promise.resolve(waiting()), confirmSyncRun });
    expect(await screen.findByText('This file is waiting for you')).toBeTruthy();
    expect(screen.getByText('Many submittals would be removed.')).toBeTruthy();
    // It takes a row out (removed: 1), so it asks first.
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(confirmSyncRun).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and use this file' }));
    await waitFor(() => expect(confirmSyncRun).toHaveBeenCalledWith('p1', 'r1'));
  });

  it('refuses it', async () => {
    const rejectSyncRun = spy({});
    render({ getFile: () => Promise.resolve(waiting()), rejectSyncRun });
    fireEvent.click(await screen.findByRole('button', { name: 'Refuse' }));
    await waitFor(() => expect(rejectSyncRun).toHaveBeenCalledWith('p1', 'r1'));
  });
});
