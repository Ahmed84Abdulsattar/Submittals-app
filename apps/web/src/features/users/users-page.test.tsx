import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { User } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { projectMethods } from '@/shared/project/test-utils';
import { meOf, problem, renderWithSession } from '@/shared/session/test-utils';
import { UsersPage } from './components/users-page';
import { chooseOption } from '@/shared/test/choose-option';

vi.mock('next/navigation', () => ({ usePathname: () => '/users', useRouter: () => ({ replace: vi.fn() }) }));
afterEach(cleanup);

const admin: User = { id: 'u1', email: 'admin@innovogroup.com', name: 'Amira Admin', role: 'ADMIN', status: 'ACTIVE', mustChangePassword: false, projectIds: [] };
const engineer: User = { ...admin, id: 'u2', email: 'engineer@innovogroup.com', name: 'Elena Engineer', role: 'ENGINEER', projectIds: ['p1'] };
const config = { allowLogEdits: true, sharepointConfigured: true, allowedEmailDomain: 'innovogroup.com', correctableFields: { SD: [], MS: [], AB: [] }, today: '2026-12-21', businessTimeZone: 'Asia/Dubai' };

function render(methods: Partial<ApiClient> = {}) {
  return renderWithSession(<UsersPage />, {
    ...projectMethods(),
    getMe: () => Promise.resolve(meOf('ADMIN')),
    getAppConfig: () => Promise.resolve(config),
    listUsers: () => Promise.resolve({ items: [admin, engineer] }),
    ...methods,
  });
}

/** Opens a row's "…" menu and picks an item. */
async function pick(name: string, item: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: item }));
}

const openCreate = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'New user' }));
  return screen.findByRole('dialog');
};

describe('UsersPage', () => {
  it('groups accounts by role, each group saying what the role can do', async () => {
    render();
    const row = (await screen.findByText('Elena Engineer')).closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('engineer@innovogroup.com')).toBeTruthy();
    expect(within(row as HTMLElement).getByText('i128')).toBeTruthy();
    expect(within(row as HTMLElement).getByText('EE')).toBeTruthy();
    // A normal account carries no status chip; only Disabled or Temporary password show.
    expect(within(row as HTMLElement).queryByText('Active')).toBeNull();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toContain('Administrator · manages users, projects and month-end · 1 user');
    expect(headers).toContain('Engineer · uploads logs, adds comments and issues · 1 user');
    expect(headers.indexOf('Administrator · manages users, projects and month-end · 1 user')).toBeLessThan(
      headers.indexOf('Engineer · uploads logs, adds comments and issues · 1 user'),
    );
  });

  it('shows at most three project chips, then +n, and the chips that are not normal', async () => {
    const busy: User = { ...engineer, id: 'u4', name: 'Busy Bee', status: 'DISABLED', mustChangePassword: true, projectIds: ['a', 'b', 'c', 'd', 'e'] };
    render({ listUsers: () => Promise.resolve({ items: [admin, busy] }) });
    const row = (await screen.findByText('Busy Bee')).closest('tr') as HTMLElement;
    expect(within(row).getByText('+2')).toBeTruthy();
    // Once, under the e-mail at every width (D54): there is no Status column.
    expect(within(row).getAllByText('Disabled')).toHaveLength(1);
    expect(within(row).getAllByText('Temporary password')).toHaveLength(1);
    expect(screen.queryByRole('columnheader', { name: 'Status' })).toBeNull();
  });

  it('lists the other projects in a tooltip of "+n" that the keyboard reaches, without opening Edit', async () => {
    const codes = ['a9', 'a10', 'a2', 'a1', 'a30'];
    render({ listUsers: () => Promise.resolve({ items: [admin, { ...engineer, projectIds: codes }] }) });
    const more = await screen.findByRole('button', { name: '+2 more: a10, a30' });
    fireEvent.focus(more);
    expect((await screen.findByRole('tooltip')).textContent).toBe('a10, a30');
    fireEvent.click(more);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('finds users by name or e-mail', async () => {
    render();
    await screen.findByText('Elena Engineer');
    const search = screen.getByRole('searchbox', { name: 'Search' });
    fireEvent.change(search, { target: { value: 'engineer@' } });
    await waitFor(() => expect(screen.queryByText('Amira Admin')).toBeNull());
    expect(screen.getByText('Elena Engineer')).toBeTruthy();
    expect(screen.getByText('1 user found')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'amira' } });
    expect(await screen.findByText('Amira Admin')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(await screen.findByText('No user matches')).toBeTruthy();
    expect(screen.queryByText('No users yet')).toBeNull();
  });

  it('opens Edit when a row is clicked, and the menu with the keyboard', async () => {
    render();
    fireEvent.click(await screen.findByText('Elena Engineer'));
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save changes' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    const trigger = screen.getByRole('button', { name: 'Actions for Elena Engineer' });
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('menu');
    expect(document.activeElement?.textContent).toBe('Edit');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toBe('Reset password');
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('is closed to everybody but administrators', async () => {
    const listUsers = vi.fn();
    render({ getMe: () => Promise.resolve(meOf('VIEWER')), listUsers });
    const state = await screen.findByTestId('no-access');
    expect(within(state).getByRole('heading', { name: 'Only administrators manage users' })).toBeTruthy();
    expect(within(state).getByRole('link', { name: 'Go to the dashboard' }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('heading', { level: 1, name: 'Users' })).toBeTruthy();
    expect(listUsers).not.toHaveBeenCalled();
  });

  it('shows a retry when the list fails', async () => {
    render({ listUsers: () => Promise.reject(new Error('down')) });
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 })).toBeTruthy();
  });

  it('explains what each role can do next to the role select', async () => {
    render();
    const guide = within(await openCreate()).getByRole('region', { name: 'What each role can do' });
    for (const role of ['Administrator', 'Technical Manager', 'Engineer', 'Viewer']) {
      expect(within(guide).getByText(role)).toBeTruthy();
    }
    expect(within(guide).getByText(/Correct log data in the app/)).toBeTruthy();
  });

  it('checks the e-mail domain before asking the API', async () => {
    const createUser = vi.fn();
    render({ createUser });
    const dialog = await openCreate();
    fireEvent.change(within(dialog).getByLabelText(/Email/), { target: { value: 'nadia@gmail.com' } });
    fireEvent.change(within(dialog).getByLabelText(/Name/), { target: { value: 'Nadia New' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }));
    expect(within(dialog).getByText('E-mail must end with @innovogroup.com.')).toBeTruthy();
    expect(createUser).not.toHaveBeenCalled();
  });

  it('creates a user and shows the temporary password once, with a copy button', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const created = { user: { ...engineer, id: 'u3', email: 'nadia@innovogroup.com', name: 'Nadia New', mustChangePassword: true }, temporaryPassword: 'Xk7mQ2pLw9RtVb4N' };
    const createUser = vi.fn(() => Promise.resolve(created));
    render({ createUser });
    const dialog = await openCreate();
    fireEvent.change(within(dialog).getByLabelText(/Email/), { target: { value: 'Nadia@innovogroup.com' } });
    fireEvent.change(within(dialog).getByLabelText(/Name/), { target: { value: 'Nadia New' } });
    clickTwice(within(dialog).getByRole('button', { name: 'Create user' }));

    expect((await screen.findByTestId('temporary-password')).textContent).toBe('Xk7mQ2pLw9RtVb4N');
    // Not an error: a warning note announced politely.
    const warning = screen.getByText(/You will not see this password again/).closest('[role="status"]');
    expect(warning?.getAttribute('data-tone')).toBe('warning');
    expect(screen.getByText('Shown once · hidden when you close this')).toBeTruthy();
    expect(createUser).toHaveBeenCalledTimes(1);
    expect(createUser).toHaveBeenCalledWith({ email: 'Nadia@innovogroup.com', name: 'Nadia New', role: 'ENGINEER', projectIds: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Copy password' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Xk7mQ2pLw9RtVb4N'));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'I have saved the password' }));
    expect(screen.queryByTestId('temporary-password')).toBeNull();
  });

  it('keeps the one-time password open on Esc and scrim clicks, and asks before the close icon', async () => {
    const created = { user: { ...engineer, id: 'u3' }, temporaryPassword: 'Xk7mQ2pLw9RtVb4N' };
    render({ createUser: () => Promise.resolve(created) });
    const dialog = await openCreate();
    fireEvent.change(within(dialog).getByLabelText(/Email/), { target: { value: 'n@innovogroup.com' } });
    fireEvent.change(within(dialog).getByLabelText(/Name/), { target: { value: 'Nadia' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }));
    await screen.findByTestId('temporary-password');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.mouseDown(screen.getByRole('presentation'));
    expect(screen.getByTestId('temporary-password')).toBeTruthy();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByTestId('temporary-password')).toBeTruthy();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('temporary-password')).toBeNull();
    confirm.mockRestore();
  });

  it('shows EMAIL_TAKEN on the e-mail field', async () => {
    render({ createUser: () => Promise.reject(problem(409, 'EMAIL_TAKEN')) });
    const dialog = await openCreate();
    fireEvent.change(within(dialog).getByLabelText(/Email/), { target: { value: 'tm@innovogroup.com' } });
    fireEvent.change(within(dialog).getByLabelText(/Name/), { target: { value: 'Tariq' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create user' }));
    expect(await within(dialog).findByText('An account with this e-mail already exists.')).toBeTruthy();
  });

  it('resets a password after confirmation and shows the new one once', async () => {
    const resetUserPassword = vi.fn(() => Promise.resolve({ temporaryPassword: 'NewTemp2026abcdEF' }));
    render({ resetUserPassword });
    await pick('Elena Engineer', 'Reset password');
    clickTwice(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reset password' }));
    expect((await screen.findByTestId('temporary-password')).textContent).toBe('NewTemp2026abcdEF');
    // A second reset would make the password just shown useless.
    expect(resetUserPassword).toHaveBeenCalledTimes(1);
    expect(resetUserPassword).toHaveBeenCalledWith('u2');
  });

  it('edits role and projects', async () => {
    const updateUser = vi.fn(() => Promise.resolve({ ...engineer, role: 'VIEWER' as const }));
    render({ updateUser });
    await pick('Elena Engineer', 'Edit');
    const dialog = await screen.findByRole('dialog');
    chooseOption(within(dialog).getByLabelText('Role'), 'VIEWER');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateUser).toHaveBeenCalledWith('u2', { name: 'Elena Engineer', role: 'VIEWER', projectIds: ['p1'] }),
    );
  });

  it('gives and takes away projects one by one in the form', async () => {
    const updateUser = vi.fn(() => Promise.resolve(engineer));
    render({ updateUser });
    await pick('Elena Engineer', 'Edit');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Remove i128 · Project i128' }));
    expect(within(dialog).getByText('No project chosen')).toBeTruthy();
    chooseOption(within(dialog).getByRole('combobox', { name: 'Projects' }), 'p1');
    expect(within(within(dialog).getByRole('list', { name: 'Projects: chosen' })).getByText('i128 · Project i128')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove i128 · Project i128' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith('u2', { name: 'Elena Engineer', role: 'ENGINEER', projectIds: [] }));
  });

  it('disables a user only after a dialog that names them and says what happens', async () => {
    const updateUser = vi.fn(() => Promise.resolve({ ...engineer, status: 'DISABLED' as const }));
    render({ updateUser });
    await pick('Elena Engineer', 'Disable');
    const dialog = await screen.findByRole('dialog', { name: 'Disable Elena Engineer?' });
    expect(within(dialog).getByText(/signed out at once and cannot sign in again until an administrator enables/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(updateUser).not.toHaveBeenCalled();

    await pick('Elena Engineer', 'Disable');
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Disable user' }));
    expect(await screen.findByText('Elena Engineer was disabled')).toBeTruthy();
    expect(updateUser).toHaveBeenCalledWith('u2', { status: 'DISABLED' });
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(updateUser).toHaveBeenCalledWith('u2', { status: 'ACTIVE' }));
  });

  it('enables a user without a dialog', async () => {
    const updateUser = vi.fn(() => Promise.resolve(engineer));
    render({ updateUser, listUsers: () => Promise.resolve({ items: [admin, { ...engineer, status: 'DISABLED' }] }) });
    await pick('Elena Engineer', 'Enable');
    expect(await screen.findByText('Elena Engineer was enabled')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(updateUser).toHaveBeenCalledWith('u2', { status: 'ACTIVE' });
  });

  it('keeps the dialog open with the reason when the API refuses (the last administrator)', async () => {
    const other: User = { ...admin, id: 'u5', name: 'Omar Other' };
    render({ updateUser: () => Promise.reject(problem(409, 'CONFLICT')), listUsers: () => Promise.resolve({ items: [admin, other] }) });
    await pick('Omar Other', 'Disable');
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disable user' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toBe('The last active administrator cannot be disabled or demoted.');
    expect(alert.getAttribute('data-tone')).toBe('danger');
  });

  it('does not offer to disable or demote yourself, and says why', async () => {
    render({ getMe: () => Promise.resolve(meOf('ADMIN', { id: 'u1' })) });
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Amira Admin' }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Edit']);
    const note = document.getElementById(menu.getAttribute('aria-describedby') ?? '');
    expect(note?.textContent).toBe(
      'Your own password: use Change password in the menu at the bottom of the side panel. Another administrator can disable this account.',
    );
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Edit' }));
    const role = within(await screen.findByRole('dialog')).getByLabelText('Role');
    expect((role as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText('You cannot change your own role. Another administrator can.')).toBeTruthy();
  });
});
