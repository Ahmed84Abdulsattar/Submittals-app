import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Permission, ProjectAdminRow, ProjectDeletePreview } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { armProgress } from '@innovo/ui';
import type { ApiClient } from '@/shared/api';
import { project, projectMethods } from '@/shared/project/test-utils';
import { meOf, problem, renderWithSession } from '@/shared/session/test-utils';
import { ProjectSettingsPage } from './project-settings-page';
import { ProjectsPage } from './projects-page';

const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/projects', useRouter: () => ({ replace: vi.fn(), push }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
});

const ADMIN: readonly Permission[] = ['users:manage', 'projects:read', 'projects:approve', 'projects:delete', 'sync:manage'];

const row: ProjectAdminRow = {
  id: 'p1',
  code: 'i128',
  name: 'Project i128',
  status: 'ACTIVE',
  files: { SD: null, MS: null, AB: null },
  submittals: { SD: 379, MS: 0, AB: 0 },
  rowsToReview: 5,
  lastImportAt: null,
  memberCount: 3,
  image: null,
};

const preview: ProjectDeletePreview = {
  files: 3,
  submittals: 812,
  comments: 14,
  corrections: 2,
  attachments: 1,
  reviewRows: 5,
  members: 3,
  monthSnapshots: 6,
};

function render(ui: React.ReactElement, methods: Partial<ApiClient> = {}, permissions: readonly Permission[] = ADMIN) {
  const client = {
    ...projectMethods(),
    getMe: () => Promise.resolve(meOf('ADMIN', { permissions: [...permissions] })),
    listAdminProjects: () => Promise.resolve({ items: [row] }),
    getProject: () => Promise.resolve(project),
    listUsers: () => Promise.resolve({ items: [] }),
    getProjectDeletePreview: vi.fn().mockResolvedValue(preview),
    deleteProject: vi.fn().mockResolvedValue(undefined),
    ...methods,
  };
  renderWithSession(ui, client);
  return client;
}

const settings = () => (
  <ProjectSettingsPage projectCode="i128" files={() => null} review={() => null} upload={(label) => <button type="button">{label}</button>} />
);

async function openFromSettings() {
  fireEvent.click(await screen.findByRole('button', { name: 'Delete project' }));
  return screen.findByRole('dialog', { name: 'Delete project i128?' });
}

describe('Delete project (project page)', () => {
  it('lists exactly what will be removed from the preview', async () => {
    const client = render(settings());
    const dialog = await openFromSettings();
    const list = await within(dialog).findByRole('list', { name: 'What will be removed' });
    const lines = within(list).getAllByRole('listitem').map((li) => li.textContent);
    expect(lines).toEqual([
      '3 uploaded or synced files',
      '812 submittal rows (every revision)',
      '14 comments',
      '2 Technical Manager corrections',
      '1 attachment',
      '5 rows to review',
      '6 closed month reports',
      '3 members lose access (their user accounts stay)',
    ]);
    expect(within(dialog).getByText(/^If its logs are still in SharePoint, the project comes back by itself within a day\./)).toBeTruthy();
    expect(client.getProjectDeletePreview).toHaveBeenCalledWith('p1');
  });

  it('is armed only by typing the exact code: "Type i128 to delete" becomes "Delete i128", then deletes', async () => {
    const client = render(settings());
    const dialog = await openFromSettings();
    await within(dialog).findByRole('list', { name: 'What will be removed' });
    const unarmed = () => within(dialog).getByRole('button', { name: 'Type i128 to delete' });
    expect(unarmed().hasAttribute('disabled')).toBe(true);
    const input = within(dialog).getByLabelText('Type i128 to confirm');
    fireEvent.change(input, { target: { value: 'i12' } });
    expect(within(dialog).queryByText('This does not match the Project Code.')).toBeNull();
    expect(unarmed().style.getPropertyValue('--arm')).toBe('0.75');
    fireEvent.change(input, { target: { value: 'i13' } });
    expect(within(dialog).getByText('This does not match the Project Code.')).toBeTruthy();
    expect(unarmed().style.getPropertyValue('--arm')).toBe('0.5');
    fireEvent.change(input, { target: { value: 'i128' } });
    const armed = within(dialog).getByRole('button', { name: 'Delete i128' });
    expect(armed.hasAttribute('disabled')).toBe(false);
    fireEvent.click(armed);
    await waitFor(() => expect(client.deleteProject).toHaveBeenCalledWith('p1'));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/projects'));
    expect(await screen.findByText('Project i128 deleted')).toBeTruthy();
  });

  it('says to wait when a sync of the project is running', async () => {
    render(settings(), { deleteProject: vi.fn().mockRejectedValue(problem(409, 'PROJECT_BUSY')) });
    const dialog = await openFromSettings();
    await within(dialog).findByRole('list', { name: 'What will be removed' });
    fireEvent.change(within(dialog).getByLabelText('Type i128 to confirm'), { target: { value: 'i128' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^(Delete i128|Type i128 to delete)$/ }));
    expect(await within(dialog).findByText(/A sync of this project is running/)).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the button off when the preview cannot be loaded', async () => {
    render(settings(), { getProjectDeletePreview: vi.fn().mockRejectedValue(new Error('down')) });
    const dialog = await openFromSettings();
    expect(await within(dialog).findByText('What will be removed could not be counted.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('Type i128 to confirm'), { target: { value: 'i128' } });
    expect(within(dialog).getByRole('button', { name: /^(Delete i128|Type i128 to delete)$/ }).hasAttribute('disabled')).toBe(true);
  });

  it('is not offered without the delete permission', async () => {
    render(settings(), {}, ['projects:read', 'projects:approve']);
    expect(await screen.findByRole('heading', { name: 'Project i128' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete project' })).toBeNull();
  });
});

describe('Delete project (Projects table row menu)', () => {
  it('opens the same dialog from the row menu without opening the row', async () => {
    const client = render(<ProjectsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Project i128' }));
    const menu = await screen.findByRole('menu', { name: 'Actions for Project i128' });
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete project i128?' });
    expect(await within(dialog).findByText('812 submittal rows (every revision)')).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Type i128 to confirm'), { target: { value: 'i128' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^(Delete i128|Type i128 to delete)$/ }));
    await waitFor(() => expect(client.deleteProject).toHaveBeenCalledWith('p1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('has Open in the menu and moves between items with the arrow keys; Escape closes it', async () => {
    render(<ProjectsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Project i128' }));
    const menu = await screen.findByRole('menu');
    const [open, del] = within(menu).getAllByRole('menuitem');
    await waitFor(() => expect(document.activeElement).toBe(open));
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(del);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Project i128' }));
    fireEvent.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Open' }));
    expect(push).toHaveBeenCalledWith('/projects/i128/settings');
  });
});

describe('armProgress', () => {
  it('fills 1 / n per correct character from the start and stops at the first wrong one', () => {
    expect(armProgress('', 'i150')).toBe(0);
    expect(armProgress('i1', 'i150')).toBe(0.5);
    expect(armProgress('i1x0', 'i150')).toBe(0.5);
    expect(armProgress(' i150 ', 'i150')).toBe(1);
    expect(armProgress('i1500', 'i150')).toBe(0.75);
  });
});
