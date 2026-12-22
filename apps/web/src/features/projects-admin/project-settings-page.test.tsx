import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { project } from '@/shared/project/test-utils';
import { meOf } from '@/shared/session/test-utils';
import { chooseOption, optionsOf } from '@/shared/test/choose-option';
import { renderSettings, row, spy } from './test/harness';

const push = vi.fn();
vi.mock('next/navigation', () => ({ usePathname: () => '/projects', useRouter: () => ({ replace: vi.fn(), push }) }));

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.unstubAllGlobals();
});

describe('Project page', () => {
  it('shows the details, the upload button and the project files and rows to review', async () => {
    renderSettings();
    expect(await screen.findByRole('heading', { name: 'Project i128' })).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Project i128');
    expect((screen.getByLabelText('Review days, first submission') as HTMLInputElement).value).toBe('14');
    expect((screen.getByLabelText('Rejection target (%)') as HTMLInputElement).value).toBe('10');
    expect(screen.getByRole('button', { name: 'Upload a file for this project' })).toBeTruthy();
    // One tab per part, Details first; the other parts render only when their tab is open.
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Details', 'Files', 'Rows to review', 'Photo', 'Members']);
    expect(screen.queryByText('files of p1')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Files' }));
    expect(screen.getByText('files of p1')).toBeTruthy();
    expect(screen.getByText('The project is found from the Project Code inside the file.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Rows to review' }));
    expect(screen.getByText('review of p1')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Details' }));
    // D54: the status chip sits beside the title; number inputs capped.
    expect(within(screen.getByTestId('page-header-meta')).getByText('Active')).toBeTruthy();
    expect(screen.getByLabelText('Review days, first submission').className).toContain('max-w-40');
  });

  it('shows the trail Project settings > project, back to the list of projects', async () => {
    renderSettings();
    const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByRole('link', { name: 'Project settings' }).getAttribute('href')).toBe('/projects');
    expect(within(trail).getByText('Project i128').getAttribute('aria-current')).toBe('page');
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
    fireEvent.click(await screen.findByRole('tab', { name: 'Members' }));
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

  it('says the project does not exist for an unknown code, under the page title', async () => {
    renderSettings({}, 'nope');
    expect(await screen.findByText('This project does not exist')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Project settings' })).toBeTruthy();
  });

  it('keeps its h1 for a user without the permission, above the no-access state', async () => {
    renderSettings({ getMe: () => Promise.resolve(meOf('ENGINEER')) });
    const state = await screen.findByTestId('no-access');
    expect(within(state).getByRole('heading', { name: 'Only administrators manage projects' })).toBeTruthy();
    const h1 = screen.getByRole('heading', { level: 1, name: 'Project settings' });
    expect(h1.compareDocumentPosition(state) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the shared error state with a retry when the project cannot be loaded', async () => {
    renderSettings({ getProject: () => Promise.reject(new Error('down')) });
    expect(await screen.findByRole('button', { name: /Try again|Retry/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Project settings' })).toBeTruthy();
  });
});
