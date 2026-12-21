import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ProjectAdminRow, User } from '@innovo/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/shared/api';
import { project, projectMethods } from '@/shared/project/test-utils';
import { meOf, renderWithSession } from '@/shared/session/test-utils';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';
import { ProjectSettingsPage } from './project-settings-page';
import { ProjectsPage } from './projects-page';

const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/projects', useRouter: () => ({ replace: vi.fn(), push }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

const spy = <T,>(value: T) => vi.fn().mockResolvedValue(value);
const ADMIN = ['users:manage', 'projects:read', 'projects:approve', 'sync:manage'] as const;

const row = (o: Partial<ProjectAdminRow> = {}): ProjectAdminRow => ({
  id: 'p1',
  code: 'i128',
  name: 'Project i128',
  status: 'ACTIVE',
  files: {
    SD: { id: 'f1', fileName: 'i128 SD Log.xlsx', status: 'IN_USE', uploadedAt: '2026-11-16T09:15:00.000Z' },
    MS: null,
    AB: { id: 'f2', fileName: 'i128 AB Log.xlsx', status: 'IN_USE', uploadedAt: '2026-11-17T09:15:00.000Z' },
  },
  submittals: { SD: 379, MS: 0, AB: 42 },
  rowsToReview: 5,
  lastImportAt: '2026-11-16T09:15:00.000Z',
  memberCount: 3,
  image: null,
  ...o,
});

const user = (id: string, name: string, role: User['role'] = 'ENGINEER'): User => ({
  id,
  name,
  email: `${id}@innovogroup.com`,
  role,
  status: 'ACTIVE',
  mustChangePassword: false,
  projectIds: [],
});

function render(ui: React.ReactElement, methods: Partial<ApiClient> = {}, role: 'ADMIN' | 'ENGINEER' = 'ADMIN') {
  const client = {
    ...projectMethods(),
    getMe: () => Promise.resolve(meOf(role, role === 'ADMIN' ? { permissions: [...ADMIN] } : {})),
    listAdminProjects: () => Promise.resolve({ items: [row()] }),
    ...methods,
  };
  renderWithSession(ui, client);
  return client;
}

describe('Projects page', () => {
  /** The card of one project (D47): the list item that holds its name link. */
  const cardOf = (name: string) => {
    const card = screen.getByRole('link', { name }).closest('li');
    if (!card) throw new Error(`No card for ${name}`);
    return card;
  };

  it('lists every project as a card with the chosen log’s file, its count, last import and members', async () => {
    render(<ProjectsPage />, {
      listAdminProjects: () =>
        Promise.resolve({ items: [row(), row({ id: 'p2', code: 'i200', name: 'New tower', status: 'PENDING', files: { SD: null, MS: null, AB: null }, lastImportAt: null })] }),
    });
    const list = await screen.findByRole('list', { name: 'All projects' });
    expect(screen.queryByRole('table')).toBeNull();
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    const card = cardOf('Project i128');
    expect(within(card).getByRole('heading', { level: 2, name: 'Project i128' })).toBeTruthy();
    expect(within(card).getByText('i128', { selector: 'p' })).toBeTruthy();
    expect(within(card).getByText('Shop Drawings file')).toBeTruthy();
    expect(within(card).getByText('i128 SD Log.xlsx')).toBeTruthy();
    expect(within(card).getByText('379')).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Active' })).toBeTruthy();
    expect(screen.queryByText('i128 AB Log.xlsx')).toBeNull();
    const pendingCard = cardOf('New tower');
    expect(within(pendingCard).getByRole('button', { name: 'Pending' })).toBeTruthy();
    expect(within(pendingCard).getByText('Never')).toBeTruthy();
    expect(within(pendingCard).getByText('No file')).toBeTruthy();
    expect(screen.getByText('2 projects · 1 pending · Times in UTC')).toBeTruthy();
    expect(screen.queryByText(/Every project, its current files/)).toBeNull();
  });

  it('shows one log at a time, Shop Drawings first; the switch moves to As Built (D40)', async () => {
    render(<ProjectsPage />);
    await screen.findByRole('list', { name: 'All projects' });
    const log = screen.getByRole('radiogroup', { name: 'Log' });
    expect(within(log).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Shop Drawings', 'Materials', 'As Built']);
    expect(within(log).getByRole('radio', { name: 'Shop Drawings' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(log).getByRole('radio', { name: 'As Built' }));
    const card = cardOf('Project i128');
    expect(await within(card).findByText('As Built file')).toBeTruthy();
    expect(within(card).getByText('i128 AB Log.xlsx')).toBeTruthy();
    expect(within(card).getByText('42')).toBeTruthy();
    expect(within(card).queryByText('379')).toBeNull();
  });

  it('shows the rows to review and the row menu on the card, above the card link', async () => {
    render(<ProjectsPage />, {}, 'ADMIN');
    expect(await screen.findByText('5 rows to review')).toBeTruthy();
    const card = cardOf('Project i128');
    expect(within(card).getByText('5 rows to review')).toBeTruthy();
    expect(within(card).getByRole('link', { name: 'Project i128' }).getAttribute('href')).toBe('/projects/i128/settings');
    expect(within(card).getAllByRole('link')).toHaveLength(1);
  });

  it('shows each project’s photo as a large cover, or its code tile without a photo (D43, D47)', async () => {
    const url = '/api/projects/p1/image?size=banner&v=2';
    const image = { url, thumbUrl: '/api/projects/p1/image?size=thumb&v=2', focalX: 0.2, focalY: 0.8, width: 1600, height: 900, updatedAt: '2026-11-23T09:00:00.000Z' };
    render(<ProjectsPage />, {
      listAdminProjects: () => Promise.resolve({ items: [row({ image }), row({ id: 'p2', code: 'i200', name: 'New tower' })] }),
    });
    await screen.findByText('New tower');
    const img = cardOf('Project i128').querySelector(`img[src="${url}"]`) as HTMLImageElement | null;
    expect(img?.style.objectPosition).toBe('20% 80%');
    expect(img?.closest('.ui-project-cover')).toBeTruthy();
    const plain = cardOf('New tower');
    expect(plain.querySelector('img')).toBeNull();
    expect(plain.querySelector('.ui-project-cover__code')?.textContent).toBe('i200');
  });

  it('keeps the cards below 768 px, with a dropdown for the log', async () => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      matches: media.includes('max-width'),
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    render(<ProjectsPage />);
    const list = await screen.findByRole('list', { name: 'All projects' });
    expect(screen.queryByRole('radiogroup', { name: 'Log' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Log' })).toBeTruthy();
    const card = within(list).getByRole('listitem');
    expect(within(card).getByRole('link', { name: 'Project i128' }).getAttribute('href')).toBe('/projects/i128/settings');
    expect(within(card).getByText('i128 SD Log.xlsx')).toBeTruthy();
  });

  it('shows an empty state, an error with a retry, and nothing to non-admins', async () => {
    render(<ProjectsPage />, { listAdminProjects: () => Promise.resolve({ items: [] }) });
    expect(await screen.findByText('No projects yet')).toBeTruthy();
    cleanup();
    render(<ProjectsPage />, { listAdminProjects: () => Promise.reject(new Error('down')) });
    expect(await screen.findByText('The projects could not be loaded')).toBeTruthy();
    cleanup();
    render(<ProjectsPage />, {}, 'ENGINEER');
    expect(await screen.findByText('Only administrators can manage projects.')).toBeTruthy();
  });
});

function renderSettings(methods: Partial<ApiClient> = {}, code = 'i128') {
  return render(
    <ProjectSettingsPage
      projectCode={code}
      files={(id) => <p>files of {id}</p>}
      review={(id) => <p>review of {id}</p>}
      upload={(label) => <button type="button">{label}</button>}
    />,
    { getProject: () => Promise.resolve(project), listUsers: () => Promise.resolve({ items: [user('u2', 'Sara'), user('u3', 'Omar'), user('u1', 'Amira', 'ADMIN')] }), ...methods },
  );
}

describe('Project page', () => {
  it('shows the details, the upload button and the project files and rows to review', async () => {
    renderSettings();
    expect(await screen.findByRole('heading', { name: 'Project i128' })).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Project i128');
    expect((screen.getByLabelText('Review days, first submission') as HTMLInputElement).value).toBe('14');
    expect((screen.getByLabelText('Rejection target (%)') as HTMLInputElement).value).toBe('10');
    expect(screen.getByRole('button', { name: 'Upload a file for this project' })).toBeTruthy();
    expect(screen.getByText('files of p1')).toBeTruthy();
    expect(screen.getByText('review of p1')).toBeTruthy();
    // The daily work first, then what is set once.
    const order = ['files of p1', 'review of p1', 'Project photo', 'Members'].map((name) => screen.getAllByText(name)[0] as HTMLElement);
    for (const [i, part] of order.slice(1).entries()) {
      expect((order[i] as HTMLElement).compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // D54: the status chip sits beside the title; number inputs capped.
    expect(within(screen.getByTestId('page-header-meta')).getByText('Active')).toBeTruthy();
    expect(screen.getByLabelText('Review days, first submission').className).toContain('max-w-40');
  });

  it('saves the name (quotes trimmed), review days and rejection target as the API shapes them', async () => {
    const updateProject = spy(project);
    renderSettings({ updateProject });
    const name = await screen.findByLabelText('Name');
    fireEvent.change(name, { target: { value: '"Harbour Tower"' } });
    fireEvent.change(screen.getByLabelText('Review days, resubmission'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('Rejection target (%)'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Excel is old after (days)'), { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateProject).toHaveBeenCalledWith('p1', {
        name: 'Harbour Tower',
        reviewDaysRev0: 14,
        reviewDaysResubmission: 9,
        rejectionTarget: 0.07,
        excelAgeWarningDays: 14,
      }),
    );
  });

  it('explains an invalid value and sends nothing', async () => {
    const updateProject = spy(project);
    renderSettings({ updateProject });
    fireEvent.change(await screen.findByLabelText('Review days, first submission'), { target: { value: '0' } });
    fireEvent.change(screen.getByLabelText('Rejection target (%)'), { target: { value: '150' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter a name.')).toBeTruthy();
    expect(screen.getByText('Enter a whole number of days from 1 to 365.')).toBeTruthy();
    expect(screen.getByText('Enter a percentage from 0 to 100.')).toBeTruthy();
    expect(updateProject).not.toHaveBeenCalled();
  });

  it('archives an active project only after a confirmation that says what changes', async () => {
    const updateProject = spy({ ...project, status: 'ARCHIVED' });
    renderSettings({ updateProject });
    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('dialog', { name: 'Archive this project?' });
    expect(within(dialog).getByText(/hidden from the dashboards and become read-only/)).toBeTruthy();
    expect(updateProject).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith('p1', { status: 'ARCHIVED' }));
  });

  it('activates an archived project', async () => {
    const updateProject = spy(project);
    renderSettings({ getProject: () => Promise.resolve({ ...project, status: 'ARCHIVED' }), listAdminProjects: () => Promise.resolve({ items: [row({ status: 'ARCHIVED' })] }), updateProject });
    fireEvent.click(await screen.findByRole('button', { name: 'Activate' }));
    const dialog = await screen.findByRole('dialog', { name: 'Activate this project?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Activate' }));
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith('p1', { status: 'ACTIVE' }));
  });

  it('activates a project left pending from before; there is no Approve any more', async () => {
    const updateProject = spy(project);
    renderSettings({
      getProject: () => Promise.resolve({ ...project, status: 'PENDING', memberIds: ['u2'] }),
      listAdminProjects: () => Promise.resolve({ items: [row({ status: 'PENDING' })] }),
      updateProject,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Activate' }));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    const dialog = await screen.findByRole('dialog', { name: 'Activate this project?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Activate' }));
    await waitFor(() => expect(updateProject).toHaveBeenCalledWith('p1', { status: 'ACTIVE' }));
  });

  it('picks the members from the users who are not administrators', async () => {
    const setProjectMembers = spy(project);
    renderSettings({ setProjectMembers });
    const field = await screen.findByRole('combobox', { name: 'Who can see this project' });
    expect(screen.getByText('No members yet: only administrators see this project.')).toBeTruthy();
    expect(optionsOf(field)).toEqual(['Sara (u2@innovogroup.com)', 'Omar (u3@innovogroup.com)']);
    chooseOption(field, 'u3');
    chooseOption(field, 'u2');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Omar (u3@innovogroup.com)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save members' }));
    await waitFor(() => expect(setProjectMembers).toHaveBeenCalledWith('p1', { userIds: ['u2'] }));
  });

  it('says so when the status cannot be changed', async () => {
    renderSettings({ updateProject: vi.fn().mockRejectedValue(new Error('no')) });
    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));
    expect(await within(dialog).findByText('The status could not be changed. Please try again.')).toBeTruthy();
  });

  it('says the project does not exist for an unknown code', async () => {
    renderSettings({}, 'nope');
    expect(await screen.findByText('This project does not exist')).toBeTruthy();
  });
});
