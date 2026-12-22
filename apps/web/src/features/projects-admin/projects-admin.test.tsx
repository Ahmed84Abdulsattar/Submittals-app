import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectsPage } from './projects-page';
import { render, row } from './test/harness';

const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/projects', useRouter: () => ({ replace: vi.fn(), push }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

describe('Projects page', () => {
  /** The table row of one project: the row that holds its name link. */
  const rowOf = (name: string) => {
    const tr = screen.getByRole('link', { name }).closest('tr');
    if (!tr) throw new Error(`No row for ${name}`);
    return tr;
  };

  it('lists every project as a table row with the chosen log’s file, its count, rows to review, last import and members', async () => {
    render(<ProjectsPage />, {
      listAdminProjects: () =>
        Promise.resolve({ items: [row(), row({ id: 'p2', code: 'i200', name: 'New tower', status: 'PENDING', files: { SD: null, MS: null, AB: null }, lastImportAt: null, rowsToReview: 0 })] }),
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Project settings' })).toBeTruthy();
    await screen.findByRole('link', { name: 'Project i128' });
    const table = screen.getByRole('table', { name: 'All projects' });
    expect(screen.queryByRole('list', { name: 'All projects' })).toBeNull();
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(expect.arrayContaining(['Project', 'Status', 'Shop Drawings file', 'Submittals', 'To review', 'Last import', 'Members']));
    const first = rowOf('Project i128');
    expect(within(first).getAllByText('i128').length).toBeGreaterThan(0);
    expect(within(first).getByText('i128 SD Log.xlsx')).toBeTruthy();
    expect(within(first).getByText('379')).toBeTruthy();
    expect(within(first).getByText('5')).toBeTruthy();
    expect(within(first).getByRole('button', { name: 'Active' })).toBeTruthy();
    expect(screen.queryByText('i128 AB Log.xlsx')).toBeNull();
    const pending = rowOf('New tower');
    expect(within(pending).getByRole('button', { name: 'Pending' })).toBeTruthy();
    expect(within(pending).getByText('Never')).toBeTruthy();
    expect(within(pending).getByText('No file')).toBeTruthy();
    // The count only: the time zone is not repeated on the page.
    expect(screen.getByText('2 projects · 1 pending')).toBeTruthy();
  });

  it('shows one log at a time, Shop Drawings first; the switch moves to As Built (D40)', async () => {
    render(<ProjectsPage />);
    await screen.findByRole('link', { name: 'Project i128' });
    const log = screen.getByRole('radiogroup', { name: 'Log' });
    expect(within(log).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Shop Drawings', 'Materials', 'As Built']);
    expect(within(log).getByRole('radio', { name: 'Shop Drawings' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(log).getByRole('radio', { name: 'As Built' }));
    expect(await screen.findByRole('columnheader', { name: /As Built file/ })).toBeTruthy();
    const tr = rowOf('Project i128');
    expect(within(tr).getByText('i128 AB Log.xlsx')).toBeTruthy();
    expect(within(tr).getByText('42')).toBeTruthy();
    expect(within(tr).queryByText('379')).toBeNull();
  });

  it('opens the project settings from the row and from its name link', async () => {
    render(<ProjectsPage />, {}, 'ADMIN');
    await screen.findByRole('link', { name: 'Project i128' });
    const tr = rowOf('Project i128');
    expect(within(tr).getByRole('link', { name: 'Project i128' }).getAttribute('href')).toBe('/projects/i128/settings');
    fireEvent.click(within(tr).getByText('379'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/projects/i128/settings'));
  });

  it('sorts by a column header', async () => {
    render(<ProjectsPage />, {
      listAdminProjects: () =>
        Promise.resolve({ items: [row(), row({ id: 'p2', code: 'i200', name: 'New tower', submittals: { SD: 900, MS: 0, AB: 0 } })] }),
    });
    await screen.findByRole('link', { name: 'Project i128' });
    const table = screen.getByRole('table', { name: 'All projects' });
    const names = () => within(table).getAllByRole('link').map((a) => a.textContent);
    expect(names()).toEqual(['Project i128', 'New tower']);
    fireEvent.click(within(table).getByRole('button', { name: /Submittals/ }));
    fireEvent.click(within(table).getByRole('button', { name: /Submittals/ }));
    await waitFor(() => expect(names()).toEqual(['New tower', 'Project i128']));
  });

  it('shows each project’s photo as a 28 px thumb, or its code tile without a photo (D43)', async () => {
    const thumbUrl = '/api/projects/p1/image?size=thumb&v=2';
    const image = { url: '/api/projects/p1/image?size=banner&v=2', thumbUrl, focalX: 0.2, focalY: 0.8, width: 1600, height: 900, updatedAt: '2026-11-23T09:00:00.000Z' };
    render(<ProjectsPage />, {
      listAdminProjects: () => Promise.resolve({ items: [row({ image }), row({ id: 'p2', code: 'i200', name: 'New tower' })] }),
    });
    await screen.findByText('New tower');
    const img = rowOf('Project i128').querySelector('.ui-thumb img') as HTMLImageElement | null;
    expect(img?.style.objectPosition).toBe('20% 80%');
    // The small picture loads the small file, not the full photo.
    expect(img?.getAttribute('src')).toBe(thumbUrl);
    expect(rowOf('Project i128').querySelector('.ui-thumb')?.getAttribute('data-size')).toBe('sm');
    const plain = rowOf('New tower');
    expect(plain.querySelector('.ui-thumb img')).toBeNull();
    expect(plain.querySelector('.ui-thumb__code')?.textContent).toBe('i200');
  });

  it('keeps the table below 768 px, with a dropdown for the log', async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media.includes('max-width'),
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<ProjectsPage />);
    await screen.findByRole('link', { name: 'Project i128' });
    expect(screen.queryByRole('radiogroup', { name: 'Log' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Log' })).toBeTruthy();
    expect(within(rowOf('Project i128')).getByRole('link', { name: 'Project i128' }).getAttribute('href')).toBe('/projects/i128/settings');
    // Phones stack each project as a block (CSS below 640 px), so the fixed columns cannot squeeze the name away.
    expect(screen.getByRole('table', { name: /projects/i }).classList.contains('ui-stack')).toBe(true);
  });

  it('shows an empty state, an error with a retry, and nothing to non-admins', async () => {
    render(<ProjectsPage />, { listAdminProjects: () => Promise.resolve({ items: [] }) });
    expect(await screen.findByText('No projects yet')).toBeTruthy();
    cleanup();
    render(<ProjectsPage />, { listAdminProjects: () => Promise.reject(new Error('down')) });
    expect(await screen.findByText('The projects could not be loaded')).toBeTruthy();
    cleanup();
    render(<ProjectsPage />, {}, 'ENGINEER');
    const state = await screen.findByTestId('no-access');
    expect(within(state).getByRole('heading', { name: 'Only administrators manage projects' })).toBeTruthy();
  });
});
