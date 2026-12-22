import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentSearch, navigationMock, resetUrl } from '@/shared/filters/test-navigation';
import { FilesPage } from './files-page';
import { readFileFilters } from './hooks/use-file-filters';
import { fileSummary, page, renderFiles } from './test-utils';
import { chooseOption, chosenValue, optionsOf } from '@/shared/test/choose-option';

const push = vi.fn();
vi.mock('next/navigation', () => ({ ...navigationMock('/import/files'), useRouter: () => ({ replace: vi.fn(), push }) }));

beforeEach(() => resetUrl());

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

/** A phone-width window: every media query below 768 px matches. */
const narrowScreen = () =>
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: media.includes('max-width'),
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

describe('Files page', () => {
  it('lists every file with the plain columns, status and counts', async () => {
    renderFiles(
      <FilesPage />,
      {
        listFiles: () =>
          Promise.resolve(
            page([
              fileSummary({ rowsToReview: 3 }),
              fileSummary({ id: 'f2', fileName: 'i128 MS Log.xlsx', logType: 'MS', format: 'LEGACY', status: 'REPLACED', uploadedBy: null }),
            ]),
          ),
      },
    );
    expect(await screen.findByText('i128 SD Log.xlsx')).toBeTruthy();
    expect(screen.queryByText('Current template')).toBeNull();
    expect(screen.getByText('Old format')).toBeTruthy();
    expect(screen.getByText('SharePoint')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Uploaded files' });
    expect(within(table).getByText('In use')).toBeTruthy();
    expect(within(table).getByText('Replaced')).toBeTruthy();
    expect(screen.getAllByText((_, el) => el?.textContent === '3 added · 2 changed · 1 removed' && el.tagName === 'SPAN' && el.className === 'text-sm').length).toBe(2);
    expect(screen.getAllByText(/Excel saved 15 Nov 2026 · 12:00/).length).toBe(2);
    expect(screen.getByRole('link', { name: '3 rows to review' }).getAttribute('href')).toBe('/import/files/f1#review');
  });

  it('shows why a refused file was refused in its row and on a phone card', async () => {
    const refused = fileSummary({ status: 'REFUSED', refusedReason: 'Project Code iXXX in C4 is the template placeholder.' });
    renderFiles(<FilesPage />, { listFiles: () => Promise.resolve(page([refused])) });
    const table = await screen.findByRole('table', { name: 'Uploaded files' });
    expect(await within(table).findByText('Project Code iXXX in C4 is the template placeholder.')).toBeTruthy();
    expect(within(table).getByText('Refused')).toBeTruthy();
    cleanup();
    narrowScreen();
    renderFiles(<FilesPage />, { listFiles: () => Promise.resolve(page([refused])) });
    const list = await screen.findByRole('list', { name: 'Uploaded files' });
    expect(await within(list).findByText('Why it was refused')).toBeTruthy();
    expect(within(list).getByText('Project Code iXXX in C4 is the template placeholder.')).toBeTruthy();
  });

  it('has the v4 columns: Project and Log live in the group header, so nothing is cut at 1440', async () => {
    renderFiles(<FilesPage />);
    await screen.findByText('i128 SD Log.xlsx');
    const table = screen.getByRole('table', { name: 'Uploaded files' });
    const headers = within(within(table).getAllByRole('rowgroup')[0] as HTMLElement).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['File', 'Status', 'Submittals', 'To review', 'Uploaded', 'Open']);
    const cells = within(within(table).getAllByRole('row')[2] as HTMLElement).getAllByRole('cell');
    expect(cells[2]?.textContent).toBe('3 added · 2 changed · 1 removed');
    expect(cells[3]?.textContent).toBe('');
    const time = cells[4]?.querySelector('time');
    // The absolute times are read out; no hover-only tooltip.
    expect(time?.hasAttribute('title')).toBe(false);
    expect(time?.textContent).toContain('16 Nov 2026 · 13:15 · Excel saved 15 Nov 2026 · 12:00');
    expect(cells[4]?.textContent).toContain('Amira Admin');
    // The subtitle is the count only; the time zone is not repeated on the page.
    expect(screen.getByText('1 file')).toBeTruthy();
    expect(screen.queryByText(/UTC/)).toBeNull();
  });

  it('says the counts in words with the zero parts muted (D54)', async () => {
    renderFiles(<FilesPage />, { listFiles: () => Promise.resolve(page([fileSummary({ counts: { added: 40, changed: 2, removed: 0 } })])) });
    await screen.findByText('i128 SD Log.xlsx');
    const table = screen.getByRole('table', { name: 'Uploaded files' });
    const removed = within(table).getByText((_, el) => el?.textContent === '0 removed' && el.classList.contains('whitespace-nowrap'));
    expect(removed.className).toContain('text-fg-zero');
    // The dot stays with the part before it (one unbreakable unit): no line starts or ends on a bare dot.
    const added = within(table).getByText((_, el) => el?.textContent === '40 added ·' && el.classList.contains('whitespace-nowrap'));
    expect(added.className).not.toContain('text-fg-zero');
    expect(within(table).getByText((_, el) => el?.textContent === '2 changed ·' && el.classList.contains('whitespace-nowrap'))).toBeTruthy();
  });

  it('groups files by project and log as version stacks, history indented under the file in use', async () => {
    const files = [
      fileSummary({ id: 'f3', fileName: 'SD v3.xlsx', status: 'WAITING' }),
      fileSummary({ id: 'f9', fileName: 'MS v1.xlsx', logType: 'MS' }),
      fileSummary({ id: 'f2', fileName: 'SD v2.xlsx', status: 'REPLACED' }),
      fileSummary({ id: 'f1', fileName: 'SD v1.xlsx', status: 'IN_USE' }),
    ];
    renderFiles(<FilesPage />, { listFiles: () => Promise.resolve(page(files)) });
    await screen.findByText('SD v3.xlsx');
    const names = [...document.querySelectorAll('[data-file-row]')].map((n) => [n.textContent?.replace(/Uploaded by hand/, ''), (n as HTMLElement).dataset.depth]);
    expect(names).toEqual([
      ['SD v3.xlsx', '0'],
      ['SD v1.xlsx', '0'],
      ['SD v2.xlsx', '1'],
      ['MS v1.xlsx', '0'],
    ]);
    const headers = screen.getAllByRole('columnheader').filter((h) => h.getAttribute('scope') === 'colgroup').map((h) => h.textContent);
    expect(headers).toEqual(['i128 Project i128 · Shop Drawings', 'i128 Project i128 · Materials']);
  });

  it('gives As Built files their own group and a Log filter option (D41)', async () => {
    const listFiles = vi.fn(() =>
      Promise.resolve(
        page([
          fileSummary({ id: 'f7', fileName: 'AB v1.xlsx', logType: 'AB' }),
          fileSummary({ id: 'f1', fileName: 'SD v1.xlsx' }),
        ]),
      ),
    );
    renderFiles(<FilesPage />, { listFiles });
    await screen.findByText('AB v1.xlsx');
    const headers = screen.getAllByRole('columnheader').filter((h) => h.getAttribute('scope') === 'colgroup').map((h) => h.textContent);
    expect(headers).toEqual(['i128 Project i128 · As Built', 'i128 Project i128 · Shop Drawings']);
    const options = optionsOf(screen.getByLabelText('Log'));
    expect(options).toEqual(['All logs', 'Shop Drawings', 'Materials', 'As Built']);
    chooseOption(screen.getByLabelText('Log'), 'AB');
    await waitFor(() => expect(listFiles).toHaveBeenLastCalledWith(expect.objectContaining({ logType: 'AB', page: 1 })));
  });

  it('switches to a flat list with a Project column', async () => {
    renderFiles(<FilesPage />);
    await screen.findByText('i128 SD Log.xlsx');
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));
    const table = screen.getByRole('table', { name: 'Uploaded files' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toContain('Project');
    expect(document.querySelector('th[scope="colgroup"]')).toBeNull();
  });

  it('shows stacked cards instead of a table below 768 px', async () => {
    narrowScreen();
    renderFiles(<FilesPage />, {
      listFiles: () => Promise.resolve(page([fileSummary({ rowsToReview: 1, format: 'LEGACY' })])),
    });
    const list = await screen.findByRole('list', { name: 'Uploaded files' });
    expect(screen.queryByRole('table')).toBeNull();
    const card = within(list).getByRole('listitem');
    expect(within(card).getByRole('link', { name: 'i128 SD Log.xlsx' }).getAttribute('href')).toBe('/import/files/f1');
    expect(within(card).getByRole('button', { name: 'In use' })).toBeTruthy();
    expect(within(card).getByText('Old format')).toBeTruthy();
    expect(within(card).getByText('Project i128 (i128)')).toBeTruthy();
    expect(within(card).getByRole('link', { name: '1 row to review' }).getAttribute('href')).toBe('/import/files/f1#review');
  });

  it('uses no old words on screen', async () => {
    renderFiles(<FilesPage />);
    await screen.findByText('i128 SD Log.xlsx');
    for (const word of ['Sync run', 'Source file', 'Superseded', 'Pending project']) {
      expect(screen.queryByText(new RegExp(word, 'i'))).toBeNull();
    }
  });

  it('opens the file when a row is clicked', async () => {
    renderFiles(<FilesPage />);
    fireEvent.click(await screen.findByText('i128 SD Log.xlsx'));
    expect(push).toHaveBeenCalledWith('/import/files/f1');
  });

  it('asks the server for the chosen filters and starts again at page one', async () => {
    const listFiles = vi.fn(() => Promise.resolve(page([fileSummary()])));
    renderFiles(<FilesPage />, { listFiles });
    await screen.findByText('i128 SD Log.xlsx');
    chooseOption(screen.getByLabelText('Status'), 'WAITING');
    await waitFor(() => expect(listFiles).toHaveBeenLastCalledWith(expect.objectContaining({ status: ['WAITING'], page: 1 })));
    chooseOption(screen.getByLabelText('Log'), 'MS');
    await waitFor(() => expect(listFiles).toHaveBeenLastCalledWith(expect.objectContaining({ status: ['WAITING'], logType: 'MS' })));
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(chosenValue(screen.getByLabelText('Status'))).toBe(''));
    expect(chosenValue(screen.getByLabelText('Log'))).toBe('');
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
  });

  it('shows the plain explanation of a status as a tooltip', async () => {
    renderFiles(<FilesPage />);
    fireEvent.focus(await screen.findByRole('button', { name: 'In use' }));
    expect(await screen.findByRole('tooltip')).toBeTruthy();
    expect(within(screen.getByRole('tooltip')).getByText(/dashboard and register read this file now/)).toBeTruthy();
  });

  it('opens on the status of the URL and keeps its filters there', async () => {
    resetUrl('status=WAITING');
    const listFiles = vi.fn(() => Promise.resolve(page([fileSummary({ status: 'WAITING' })])));
    renderFiles(<FilesPage />, { listFiles });
    await screen.findByText('i128 SD Log.xlsx');
    expect(listFiles).toHaveBeenCalledTimes(1);
    expect(listFiles).toHaveBeenCalledWith(expect.objectContaining({ status: ['WAITING'], page: 1 }));
    expect(chosenValue(screen.getByLabelText('Status'))).toBe('WAITING');
    chooseOption(screen.getByLabelText('Log'), 'MS');
    await waitFor(() => expect(Object.fromEntries(currentSearch())).toEqual({ status: 'WAITING', logType: 'MS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(currentSearch().toString()).toBe(''));
  });

  it('leaves out what the URL gets wrong and keeps the rest', () => {
    const read = (query: string) => readFileFilters(new URLSearchParams(query));
    expect(read('status=LOST&logType=AB&project=p1')).toEqual({ logType: 'AB' });
    expect(read('status=WAITING,REFUSED&from=2026-12-01&to=soon')).toEqual({ status: ['WAITING'], from: '2026-12-01' });
    expect(read('')).toEqual({});
  });

  it('shows an empty state, with and without filters', async () => {
    renderFiles(<FilesPage />, { listFiles: () => Promise.resolve(page([])) });
    expect(await screen.findByText('No files yet')).toBeTruthy();
    chooseOption(screen.getByLabelText('Status'), 'UNDONE');
    expect(await screen.findByText('No files match')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Clear filters' }).length).toBe(2);
  });

  it('shows an error with a retry', async () => {
    renderFiles(<FilesPage />, { listFiles: () => Promise.reject(new Error('down')) });
    expect(await screen.findByText('The files could not be loaded')).toBeTruthy();
  });

  it('leads back to Import and sync, the page it is opened from, with the trail Import and sync > Files (ADR-0026)', async () => {
    renderFiles(<FilesPage />, { listFiles: () => Promise.resolve(page([fileSummary()])) });
    const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Import and sync' }).getAttribute('href')).toBe('/import');
    expect(within(trail).getByText('Files').getAttribute('aria-current')).toBe('page');
  });

  it('is for administrators only', async () => {
    renderFiles(<FilesPage />, {}, 'ENGINEER');
    const state = await screen.findByTestId('no-access');
    expect(within(state).getByRole('heading', { name: 'Only administrators see the uploaded files' })).toBeTruthy();
    expect(within(state).getByRole('link', { name: 'Go to the dashboard' })).toBeTruthy();
    expect(screen.queryByText('i128 SD Log.xlsx')).toBeNull();
  });
});
