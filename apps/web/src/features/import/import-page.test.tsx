import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as sharedApi from '@/shared/api';
import { ADMIN, ENGINEER, VIEWER, attention, fileSummary, renderImport, run, spy } from './test-utils';

vi.mock('next/navigation', () => ({
  usePathname: () => '/import',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

const mockMode = vi.hoisted(() => ({ value: true }));
vi.mock('@/shared/api', async (importOriginal) => ({
  ...(await importOriginal<typeof sharedApi>()),
  isMockMode: () => mockMode.value,
}));

afterEach(() => {
  cleanup();
  mockMode.value = true;
});

describe('Import hub', () => {
  it('opens the upload dialog from ?upload=1 (the palette action) and drops the parameter', async () => {
    window.history.replaceState(null, '', '/import?upload=1');
    renderImport(ADMIN);
    expect(await screen.findByRole('dialog', { name: 'Upload Excel' })).toBeTruthy();
    expect(window.location.search).toBe('');
  });

  it('shows two cards for an admin, SharePoint as one line when off, and none of the old sections (D54)', async () => {
    renderImport(ADMIN);
    expect(await screen.findByText('Needs your attention')).toBeTruthy();
    expect(screen.getByText('Recent files')).toBeTruthy();
    expect(await screen.findByText('SharePoint sync is off. Manual upload is the fallback.')).toBeTruthy();
    expect(screen.queryByText('SharePoint connection')).toBeNull();
    // A15: the zone once in the subtitle, never per row.
    expect(screen.getByText(/found from the file itself\. Times in UTC\.$/)).toBeTruthy();
    expect(screen.queryAllByText(/\d{2}:\d{2} UTC/)).toHaveLength(0);
    expect(await screen.findByText('All clear')).toBeTruthy();
    expect(screen.queryByText('Sync runs')).toBeNull();
    expect(screen.queryByText('Source files')).toBeNull();
    expect(screen.queryByText('Pending projects')).toBeNull();
  });

  it('tells who can do nothing here what the page is for, with the way to the dashboard', async () => {
    renderImport(VIEWER);
    expect(await screen.findByText('Nothing to do here for you')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the dashboard' }).getAttribute('href')).toBe('/');
    expect(screen.queryByText('Needs your attention')).toBeNull();
  });

  it('tells an engineer what uploading is for, naming SharePoint only when its sync is on', async () => {
    const config = (sharepointConfigured: boolean) => ({
      getAppConfig: () => Promise.resolve({ allowLogEdits: true, sharepointConfigured, allowedEmailDomain: 'innovogroup.com', correctableFields: { SD: [], MS: [], AB: [] } }),
    });
    renderImport(ENGINEER, config(true));
    expect(await screen.findByText('Logs normally arrive from SharePoint by themselves. Upload an Excel log by hand only when it is needed.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload Excel' })).toBeTruthy();
    cleanup();
    renderImport(ENGINEER, config(false));
    expect(await screen.findByText('Upload an Excel log. The project and the log are found from the file itself.')).toBeTruthy();
    expect(screen.queryByText(/SharePoint/)).toBeNull();
    expect(screen.queryByText('Nothing to do here for you')).toBeNull();
  });

  it('lists the last files with their log, plain statuses and a link to all files', async () => {
    renderImport(ADMIN, {
      getImportAttention: () =>
        Promise.resolve(
          attention({
            recentFiles: [
              fileSummary(),
              fileSummary({ id: 'f2', fileName: 'i128 AB Log.xlsx', logType: 'AB', status: 'REPLACED' }),
            ],
          }),
        ),
    });
    expect(await screen.findByRole('link', { name: 'i128 SD Log.xlsx' })).toBeTruthy();
    expect(screen.getByText('In use')).toBeTruthy();
    expect(screen.getByText('Replaced')).toBeTruthy();
    expect(screen.getByText(/^i128 · As Built · /)).toBeTruthy();
    expect(screen.getByText(/^i128 · Shop Drawings · /)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All files' }).getAttribute('href')).toBe('/import/files');
  });

  it('says there are no files yet', async () => {
    renderImport(ADMIN);
    expect(await screen.findByText('No files yet')).toBeTruthy();
  });

  it('links to the rows to review with their count', async () => {
    renderImport(ADMIN, { getImportAttention: () => Promise.resolve(attention({ rowsToReview: 7 })) });
    expect(await screen.findByText('7 rows to review')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review rows' }).getAttribute('href')).toBe('/import/review');
    expect(screen.queryByText('All clear')).toBeNull();
  });

  it('confirms a waiting file through its latest run', async () => {
    const waiting = fileSummary({ id: 'f9', fileName: 'i128 MS Log.xlsx', logType: 'MS', status: 'WAITING', origin: 'SHAREPOINT', uploadedBy: null, waitingRunId: 'r9' });
    const getFile = spy({ ...waiting, latestRunId: 'r9', holds: [], fileWarnings: [], skippedRows: 0, history: [], dashboardCheck: null, allowed: { undo: false, reuse: false, delete: true } });
    const confirmSyncRun = spy(run());
    renderImport(ADMIN, {
      getImportAttention: () => Promise.resolve(attention({ waitingSyncs: 1, waitingFiles: [waiting] })),
      getFile,
      confirmSyncRun,
    });
    expect(await screen.findByText('1 file is waiting for you')).toBeTruthy();
    expect(screen.getByText('i128 · Materials')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm i128 MS Log.xlsx' }));
    await waitFor(() => expect(confirmSyncRun).toHaveBeenCalledWith('p1', 'r9'));
    expect(getFile).not.toHaveBeenCalled();
  });

  it('asks before the first current-template file puts the old-format log aside, with the figures of both', async () => {
    const waiting = fileSummary({
      id: 'f9',
      fileName: 'i128 SD Log v2.xlsx',
      status: 'WAITING',
      waitingRunId: 'r9',
      counts: { added: 51, changed: 0, removed: 0 },
      waiting: { holds: [{ code: 'LEGACY_SWITCH', message: 'x', legacyRowsToRetire: 905 }], rows: 51, submittals: 40, oldFormat: { rows: 905, submittals: 557 } },
    });
    const confirmSyncRun = spy(run());
    renderImport(ADMIN, { getImportAttention: () => Promise.resolve(attention({ waitingSyncs: 1, waitingFiles: [waiting] })), confirmSyncRun });
    expect(await screen.findByText('First file in the current template for this log. It brings 40 submittals and puts the old-format log aside (557 submittals).')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm i128 SD Log v2.xlsx' }));
    const dialog = await screen.findByRole('dialog', { name: 'Use this file?' });
    expect(confirmSyncRun).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText('What you are confirming').textContent).toBe('Projecti128 · Project i128LogShop DrawingsFilei128 SD Log v2.xlsx');
    expect(within(dialog).getByText(/its 557 submittals stay as history and no longer count/)).toBeTruthy();
    expect(within(dialog).getByText('This file takes its place with 40 submittals.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Use this file?' })).toBeNull());
    expect(confirmSyncRun).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm i128 SD Log v2.xlsx' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm and use this file' }));
    await waitFor(() => expect(confirmSyncRun).toHaveBeenCalledWith('p1', 'r9'));
  });

  it('asks before a file that removes rows, and speaks of rows when the submittals were not counted', async () => {
    const removing = fileSummary({ id: 'f8', fileName: 'small.xlsx', status: 'WAITING', waitingRunId: 'r8', counts: { added: 0, changed: 0, removed: 1200 } });
    const older = fileSummary({
      id: 'f9',
      fileName: 'first.xlsx',
      status: 'WAITING',
      waitingRunId: 'r9',
      waiting: { holds: [], rows: 51, submittals: null, oldFormat: { rows: 905, submittals: null } },
    });
    renderImport(ADMIN, { getImportAttention: () => Promise.resolve(attention({ waitingSyncs: 2, waitingFiles: [removing, older] })) });
    expect(await screen.findByText('Would add 0, change 0 and remove 1,200 rows.')).toBeTruthy();
    expect(screen.getByText(/It brings 51 rows and puts the old-format log aside \(905 rows\)\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm small.xlsx' }));
    const dialog = await screen.findByRole('dialog', { name: 'Use this file?' });
    expect(within(dialog).getByText(/1,200 rows of the file in use are not in this one/)).toBeTruthy();
  });

  it('refuses a waiting file', async () => {
    const waiting = fileSummary({ id: 'f9', fileName: 'i128 MS Log.xlsx', status: 'WAITING', waitingRunId: 'r9' });
    const rejectSyncRun = spy(run());
    renderImport(ADMIN, {
      getImportAttention: () => Promise.resolve(attention({ waitingSyncs: 1, waitingFiles: [waiting] })),
      getFile: spy({ ...waiting, latestRunId: 'r9', holds: [], fileWarnings: [], skippedRows: 0, history: [], dashboardCheck: null, allowed: { undo: false, reuse: false, delete: true } }),
      rejectSyncRun,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Refuse i128 MS Log.xlsx' }));
    await waitFor(() => expect(rejectSyncRun).toHaveBeenCalledWith('p1', 'r9'));
  });

  it('shows an error with a retry when the hub cannot load', async () => {
    renderImport(ADMIN, { getImportAttention: () => Promise.reject(new Error('down')) });
    expect((await screen.findAllByText('The list could not be loaded')).length).toBeGreaterThan(0);
  });
});

describe('Reset demo data', () => {
  it('is not offered when the app talks to the real API', async () => {
    mockMode.value = false;
    renderImport(VIEWER);
    await screen.findByRole('heading', { name: 'Import' });
    expect(screen.queryByRole('button', { name: 'Reset demo data' })).toBeNull();
  });

  it('asks in the page first and only resets after confirmation', async () => {
    const resetDemoData = spy({ status: 'ok' });
    renderImport(VIEWER, { resetDemoData });
    fireEvent.click(await screen.findByRole('button', { name: 'Reset demo data' }));
    expect(resetDemoData).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Confirm reset' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Reset demo data' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }));
    await waitFor(() => expect(resetDemoData).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Confirm reset' })).toBeNull());
  });
});
