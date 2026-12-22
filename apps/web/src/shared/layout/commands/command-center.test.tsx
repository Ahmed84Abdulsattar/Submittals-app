import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileSummary, Submittal } from '@innovo/contracts';
import { meOf, renderWithSession } from '../../session/test-utils';
import { AppShell } from '../app-shell';
import { goToBindings } from './go-to';
import { NAV_ITEMS } from '../nav-items';
import { interleave } from '../../search';
import { submittalSearch } from './use-palette-entries';
import { vocabulary } from './palette-items';
import { groupShortcuts } from './shortcut-sheet';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn(), push }),
}));

const thumbUrl = '/api/projects/p1/image?size=thumb&v=1';
const image = { url: '/api/projects/p1/image?size=banner&v=1', thumbUrl, focalX: 0.5, focalY: 0.35, width: 1600, height: 900, updatedAt: '2026-11-23T09:00:00.000Z' };
const projects = [
  { id: 'p1', code: 'i128', name: 'Tower Residences', image },
  { id: 'p2', code: 'i125', name: 'Marina Heights', image: null },
];
const submittal = { id: 's1', projectId: 'p1', logType: 'AB', submittalRef: 'ARC-0023', rev: 1, status: 'C' } as unknown as Submittal;

function renderShell(role: 'VIEWER' | 'ENGINEER' | 'ADMIN' = 'ENGINEER', files: { items: FileSummary[]; total: number } = { items: [], total: 0 }) {
  const listPortfolioSubmittals = vi.fn((query: { logType: string }) =>
    Promise.resolve({ items: query.logType === 'AB' ? [submittal] : [], page: 1, pageSize: 6, total: 1, totalPages: 1 }),
  );
  const logout = vi.fn(() => Promise.resolve());
  renderWithSession(
    <AppShell>
      <p>page</p>
    </AppShell>,
    {
      getMe: () => Promise.resolve(meOf(role, files.total > 0 ? { permissions: ['projects:read', 'sync:manage'] } : {})),
      listProjects: () => Promise.resolve({ items: projects }),
      listFiles: () => Promise.resolve({ ...files, page: 1, pageSize: 50, totalPages: Math.ceil(files.total / 50) }),
      listPortfolioSubmittals,
      logout,
    } as never,
  );
  return { listPortfolioSubmittals, logout };
}

const key = (k: string, init: KeyboardEventInit = {}) => act(() => void fireEvent.keyDown(document.body, { key: k, ...init }));
const palette = () => screen.getByRole('dialog', { name: 'Command palette' });

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  push.mockReset();
});

describe('command palette', () => {
  it('offers a viewer no Import page and no upload, in the palette and in the shortcuts', async () => {
    renderShell('VIEWER');
    await screen.findByText('page');
    key('k', { ctrlKey: true });
    fireEvent.change(within(palette()).getByRole('combobox'), { target: { value: 'Lessons' } });
    await within(palette()).findByRole('option', { name: /Lessons learned/ });
    fireEvent.change(within(palette()).getByRole('combobox'), { target: { value: 'Import' } });
    await waitFor(() => expect(within(palette()).queryByRole('option', { name: /Lessons learned/ })).toBeNull());
    expect(within(palette()).queryByRole('option', { name: /Import/ })).toBeNull();
    expect(within(palette()).queryByRole('option', { name: /Upload Excel/ })).toBeNull();
  });

  it('opens with Ctrl+K, finds a project by name and opens its dashboard', async () => {
    renderShell();
    await screen.findByText('page');
    key('k', { ctrlKey: true });
    const input = within(palette()).getByRole('combobox');
    fireEvent.change(input, { target: { value: 'Tower' } });
    const option = await within(palette()).findByRole('option', { name: /i128 Tower Residences/ });
    fireEvent.click(option);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/projects/i128'));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Command palette' })).toBeNull());
  });

  it('leads each project result with its photo thumbnail, or the code tile without a photo (D43)', async () => {
    renderShell();
    await screen.findByText('page');
    key('k', { ctrlKey: true });
    fireEvent.change(within(palette()).getByRole('combobox'), { target: { value: 'i12' } });
    const tower = await within(palette()).findByRole('option', { name: /i128 Tower Residences/ });
    expect(tower.querySelector('img')?.getAttribute('src')).toBe(thumbUrl);
    const marina = within(palette()).getByRole('option', { name: /i125 Marina Heights/ });
    expect(marina.querySelector('img')).toBeNull();
    expect(marina.querySelector('.ui-thumb')?.textContent).toContain('i125');
  });

  it('finds a submittal by Ref No. through the portfolio list and opens it on its own log in the register', async () => {
    const { listPortfolioSubmittals } = renderShell();
    await screen.findByText('page');
    key('k', { ctrlKey: true });
    fireEvent.change(within(palette()).getByRole('combobox'), { target: { value: 'ARC-0023' } });
    const option = await within(palette()).findByRole('option', { name: /ARC-0023 R1.*i128 · As Built · C/ });
    for (const logType of ['SD', 'MS', 'AB']) expect(listPortfolioSubmittals).toHaveBeenCalledWith({ logType, pageSize: 6, q: 'ARC-0023' });
    fireEvent.click(option);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/submittals?project=p1&logType=AB&open=s1'));
  });

  it('says that only the newest 50 files are searched when there are more, and not otherwise', async () => {
    const file = { id: 'f1', fileName: 'i128 SD Log.xlsx', logType: 'SD', project: { id: 'p1', code: 'i128', name: 'Tower Residences' } } as unknown as FileSummary;
    const type = (value: string) => fireEvent.change(within(palette()).getByRole('combobox'), { target: { value } });
    renderShell('ADMIN', { items: [file], total: 320 });
    await screen.findByText('page');
    key('k', { ctrlKey: true });
    type('SD Log');
    expect(await within(palette()).findByRole('option', { name: /i128 SD Log/ })).toBeTruthy();
    expect(within(palette()).getByText('Newest 50 files')).toBeTruthy();
    type('zzzzqq');
    expect(await within(palette()).findByText(/Only the newest 50 files are searched here/)).toBeTruthy();
    cleanup();
    renderShell('ADMIN', { items: [file], total: 1 });
    await screen.findByText('page');
    key('k', { ctrlKey: true });
    type('SD Log');
    await within(palette()).findByRole('option', { name: /i128 SD Log/ });
    expect(within(palette()).getByText('Files')).toBeTruthy();
    type('zzzzqq');
    expect(await within(palette()).findByText('Nothing matches')).toBeTruthy();
  });

  it('has no Search item in the side panel (D56); the phone bar and the scope bar search buttons open it, and Actions signs out', async () => {
    const { logout } = renderShell();
    await screen.findByText('page');
    for (const nav of screen.getAllByRole('navigation', { name: 'Main' })) {
      expect(within(nav.parentElement as HTMLElement).queryByRole('button', { name: /^Search/ })).toBeNull();
    }
    const search = screen.getAllByRole('button', { name: /^Search/ });
    // The phone bar's (a header) and, on a scoped page, the scope bar's (shown from 1024 px).
    expect(search.map((b) => (b.closest('header') ? 'top bar' : b.closest('[data-testid="scope-bar"]') ? 'scope bar' : 'other'))).toEqual([
      'top bar',
      'scope bar',
    ]);
    fireEvent.click(search[1] as HTMLElement);
    expect(palette()).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(search[0] as HTMLElement);
    fireEvent.change(within(palette()).getByRole('combobox'), { target: { value: 'Sign out' } });
    fireEvent.click(await within(palette()).findByRole('option', { name: /Sign out/ }));
    await waitFor(() => expect(logout).toHaveBeenCalled());
  });
});

describe('shortcuts', () => {
  it('says it is signing out when the palette closes, and says so when the sign-out fails', async () => {
    const { logout } = renderShell();
    logout.mockImplementationOnce(() => Promise.reject(new Error('offline')));
    await screen.findByText('page');
    key('k', { ctrlKey: true });
    fireEvent.change(within(palette()).getByRole('combobox'), { target: { value: 'Sign out' } });
    fireEvent.click(await within(palette()).findByRole('option', { name: /Sign out/ }));
    expect(await screen.findByText('Signing out…')).toBeTruthy();
    expect(await screen.findByText('You could not be signed out. Try again.')).toBeTruthy();
  });

  it('g then r goes to the register; ? lists the shortcuts', async () => {
    renderShell();
    await screen.findByText('page');
    key('g');
    key('r');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/submittals'));
    key('?');
    const sheet = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(sheet).getByText('Register')).toBeTruthy();
    expect(within(sheet).getByText('Open the command palette')).toBeTruthy();
  });

  it('binds g-keys only to pages the user can open', () => {
    const keys = goToBindings(NAV_ITEMS).map((b) => b.key);
    expect(keys).toEqual(['d', 'p', 'n', 'c', 'r', 'k', 's', 'i', 'l', 'u']);
  });

  it('groups the sheet with General first and no duplicates', () => {
    const groups = groupShortcuts([
      { spec: 'mod+k', description: 'Command palette', group: 'General' },
      { spec: 'g d', description: 'Dashboard', group: 'Go to' },
    ]);
    expect(groups.map((g) => g.group)).toEqual(['General', 'Go to']);
    expect(groups[0]?.items).toHaveLength(1);
  });
});

describe('submittalSearch', () => {
  it('sends the text as q, the project and status chips as filters, one query per log (D40)', () => {
    expect(submittalSearch('a', [], projects)).toBeNull();
    const base = { pageSize: 6, q: 'facade', projectIds: ['p1'], status: ['C'] };
    expect(submittalSearch('facade', [{ kind: 'project', value: 'i128' }, { kind: 'status', value: 'C' }], projects)).toEqual([
      { logType: 'SD', ...base },
      { logType: 'MS', ...base },
      { logType: 'AB', ...base },
    ]);
  });

  it('searches only the log chip’s log (As Built included) and ignores an unknown one', () => {
    expect(submittalSearch('facade', [{ kind: 'log', value: 'AB' }], projects)).toEqual([{ logType: 'AB', pageSize: 6, q: 'facade' }]);
    expect(submittalSearch('facade', [{ kind: 'log', value: 'MEP' }], projects)?.map((q) => q.logType)).toEqual(['SD', 'MS', 'AB']);
  });

  it('takes the logs in turns so each shows its best matches', () => {
    expect(interleave([['s1', 's2', 's3'], [], ['a1']])).toEqual(['s1', 'a1', 's2', 's3']);
    expect(interleave([])).toEqual([]);
  });
});

describe('palette vocabulary', () => {
  it('offers the three log codes as case-sensitive chips with their names', () => {
    const log = vocabulary(projects).find((v) => v.kind === 'log');
    expect(log?.caseSensitive).toBe(true);
    expect(log?.values).toEqual([
      { value: 'SD', label: 'Shop Drawings' },
      { value: 'MS', label: 'Materials' },
      { value: 'AB', label: 'As Built' },
    ]);
  });
});
