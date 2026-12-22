import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IssueListQuery, IssueUpdate } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { clickTwice } from '@/shared/api/test-click-twice';
import { chosenProject, pickProject } from '@/shared/filters/test-pick-project';
import { project, projectMethods } from '@/shared/project/test-utils';
import { meOf } from '@/shared/session/test-utils';
import { IssuesPage } from './issues-page';
import { concern, fakeClient, impact, page, renderWithApi } from './test-utils';
import { chooseOption, chosenValue, optionsOf } from '@/shared/test/choose-option';

vi.mock('next/navigation', () => ({ usePathname: () => '/issues', useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

const byType = (query?: IssueListQuery) =>
  Promise.resolve(query?.type?.[0] === 'IMPACT' ? page([impact]) : page([concern]));

describe('Issues screen', () => {
  it('lists areas of concern and switches to the impact log', async () => {
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: (query) => byType(query) }));
    expect(await screen.findByText('Crane clash')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Impact log' }));
    expect(await screen.findByText('Late drawings')).toBeTruthy();
    expect(screen.getByText('EI-3')).toBeTruthy();
  });

  it('shows the status as a coloured tag: Open / Reopened attention with their own icon, Closed done (D57)', async () => {
    const rows = [concern, { ...concern, id: 'i3', status: 'REOPENED' as const }, { ...concern, id: 'i4', status: 'CLOSED' as const }];
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: () => Promise.resolve(page(rows)) }));
    await screen.findAllByText('Crane clash');
    const tag = (status: string) => document.querySelector(`[data-issue-status="${status}"]`) as HTMLElement;
    expect(tag('OPEN').textContent).toBe('Open');
    expect(tag('REOPENED').textContent).toBe('Reopened');
    expect(tag('CLOSED').textContent).toBe('Closed');
    expect(tag('OPEN').className).toContain('bg-nosub-tint');
    expect(tag('REOPENED').className).toContain('bg-nosub-tint');
    expect(tag('CLOSED').className).toContain('bg-approved-tint');
    const icon = (status: string) => tag(status).querySelector('svg')?.innerHTML;
    expect(icon('OPEN')).not.toBe(icon('REOPENED'));
  });

  it('filters by status: Open / Closed / Reopened, sent to the API, and Clear filters resets it', async () => {
    const listIssues = vi.fn((query?: IssueListQuery) => Promise.resolve(query?.status ? page([]) : page([concern])));
    renderWithApi(<IssuesPage />, fakeClient({ listIssues }));
    await screen.findByText('Crane clash');
    const filter = screen.getByRole('combobox', { name: 'Status' });
    expect(optionsOf(filter)).toEqual(['All statuses', 'Open', 'Closed', 'Reopened']);
    chooseOption(filter, 'CLOSED');
    await waitFor(() => expect(listIssues).toHaveBeenLastCalledWith(expect.objectContaining({ status: ['CLOSED'], page: 1 })));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Crane clash')).toBeTruthy();
    expect(chosenValue(screen.getByRole('combobox', { name: 'Status' }))).toBe('');
  });

  it('shows an empty state when there are no issues', async () => {
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: () => Promise.resolve(page([])) }));
    expect(await screen.findByText('No issues yet')).toBeTruthy();
    expect(screen.getByText('Issues are added here in the app.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'New issue' })).toHaveLength(1);
    // The one primary action sits in the page header, not in the empty state or the control row.
    expect(screen.getByRole('button', { name: 'New issue' }).closest('header')).not.toBeNull();
  });

  it('lists the issues of every project first, and narrows to the ones that name the chosen project', async () => {
    const listIssues = vi.fn((query?: IssueListQuery) => Promise.resolve(query?.project ? page([]) : page([concern])));
    renderWithApi(<IssuesPage />, fakeClient({ ...projectMethods(), listIssues }));
    expect(await screen.findByText('Crane clash')).toBeTruthy();
    expect(chosenProject()).toBe('');
    expect(listIssues).toHaveBeenCalledWith({ type: ['CONCERN'], page: 1, pageSize: 25 });
    await pickProject('p1');
    await waitFor(() => expect(listIssues).toHaveBeenLastCalledWith(expect.objectContaining({ project: ['p1'], page: 1 })));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Crane clash')).toBeTruthy();
    expect(chosenProject()).toBe('');
  });

  it('shows the codes of the projects an issue names, without those the reader cannot open', async () => {
    const projects = projectMethods([project, { ...project, id: 'p2', code: 'i125', name: 'Marina Heights' }]);
    const named = { ...concern, projectIds: ['p1', 'p2', 'hidden'] };
    renderWithApi(<IssuesPage />, fakeClient({ ...projects, listIssues: () => Promise.resolve(page([named])) }));
    const codes = await screen.findByText('i128, i125');
    // Codes wrap to two lines; no hover-only tooltip.
    expect(codes.hasAttribute('title')).toBe(false);
    expect(codes.className).toContain('line-clamp-2');
    expect(codes.closest('td')?.textContent).toContain('Crane clash');
  });

  it('wraps long free text to two lines, with no hover-only tooltip', async () => {
    const buildingCodes = Array.from({ length: 12 }, (_, i) => `B${i + 1}`);
    const long = { ...impact, buildingCodes, letterReference: 'INN/2026/CONS/LET/000123', risk: 'High, on the critical path', originator: 'Consultant, structural team' };
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: () => Promise.resolve(page([long])) }));
    fireEvent.click(screen.getByRole('tab', { name: 'Impact log' }));
    await screen.findByText('Late drawings');
    for (const text of [buildingCodes.join(', '), long.letterReference, long.risk, long.originator]) {
      const cell = screen.getByText(text);
      expect(cell.closest('[title]')).toBeNull();
      expect(cell.closest('.ui-clamp')).not.toBeNull();
    }
  });

  it('shows a filtered-empty state with Clear filters when a search finds nothing', async () => {
    const listIssues = (query?: IssueListQuery) =>
      Promise.resolve(query?.q ? page([]) : page([concern]));
    renderWithApi(<IssuesPage />, fakeClient({ listIssues }));
    await screen.findByText('Crane clash');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No issues match these filters')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Crane clash')).toBeTruthy();
  });

  it('puts the search inline in the toolbar: / focuses it and the query reaches the API after typing stops', async () => {
    const listIssues = vi.fn((query?: IssueListQuery) => Promise.resolve(query?.q ? page([]) : page([concern])));
    renderWithApi(<IssuesPage />, fakeClient({ listIssues }));
    await screen.findByText('Crane clash');
    fireEvent.keyDown(document.body, { key: '/' });
    const search = screen.getByRole('searchbox', { name: 'Search areas of concern' });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: 'crane' } });
    await waitFor(() => expect(listIssues).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'crane' })));
  });

  it('shows an error state with a retry when loading fails', async () => {
    const listIssues = vi.fn().mockRejectedValue(new Error('down'));
    renderWithApi(<IssuesPage />, fakeClient({ listIssues }));
    expect(
      await screen.findByText('Issues could not be loaded', {}, { timeout: 4000 }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('edits an issue in the drawer and sends only the changed fields; no free-text status field', async () => {
    const updateIssue = vi.fn().mockResolvedValue({ ...concern, actionBy: 'Consultant' });
    renderWithApi(
      <IssuesPage />,
      fakeClient({ listIssues: (query) => byType(query), updateIssue }),
    );
    fireEvent.click(await screen.findByText('Crane clash'));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).queryByRole('textbox', { name: /Status/ })).toBeNull();
    fireEvent.change(within(drawer).getByLabelText(/Action by/), { target: { value: 'Consultant' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith('i1', { actionBy: 'Consultant' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes an open issue with "Close issue", then offers "Reopen issue" (D57)', async () => {
    const updateIssue = vi.fn((_id: string, input: IssueUpdate) => Promise.resolve({ ...concern, ...input, submittals: [] }));
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: (query) => byType(query), updateIssue }));
    fireEvent.click(await screen.findByText('Crane clash'));
    const drawer = await screen.findByRole('dialog');
    const group = within(drawer).getByRole('group', { name: 'Status' });
    expect(within(group).getByText('Open')).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Close issue' }));
    await waitFor(() => expect(updateIssue).toHaveBeenCalledWith('i1', { status: 'CLOSED' }));
    expect(await within(group).findByRole('button', { name: 'Reopen issue' })).toBeTruthy();
    expect(within(group).getByText('Closed')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(within(group).getByRole('button', { name: 'Reopen issue' }));
    await waitFor(() => expect(updateIssue).toHaveBeenLastCalledWith('i1', { status: 'REOPENED' }));
    expect(await within(group).findByText('Reopened')).toBeTruthy();
    expect(within(group).getByRole('button', { name: 'Close issue' })).toBeTruthy();
  });

  it('while the status changes, the edits cannot be saved and the drawer stays open; while saving, the status waits', async () => {
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: (query) => byType(query), updateIssue: () => new Promise<never>(() => undefined) }));
    fireEvent.click(await screen.findByText('Crane clash'));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close issue' }));
    await waitFor(() => expect(drawer.getAttribute('aria-busy')).toBe('true'));
    expect(within(drawer).getByRole('button', { name: 'Save changes' })).toHaveProperty('disabled', true);
    expect(within(drawer).getByLabelText(/Action by/)).toHaveProperty('disabled', true);
  });

  it('while the edits are saved, the status cannot be changed', async () => {
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: (query) => byType(query), updateIssue: () => new Promise<never>(() => undefined) }));
    fireEvent.click(await screen.findByText('Crane clash'));
    const drawer = await screen.findByRole('dialog');
    fireEvent.change(within(drawer).getByLabelText(/Action by/), { target: { value: 'Consultant' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(within(drawer).getByRole('button', { name: 'Close issue' })).toHaveProperty('disabled', true));
  });

  it('shows the server refusal sentence when a status change is refused', async () => {
    const sentence = 'An issue can only be closed when open or reopened, and reopened when closed.';
    const problem = {
      type: 'about:blank',
      title: 'This status change is not allowed',
      status: 422,
      code: 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
      detail: sentence,
    } as const;
    const updateIssue = vi.fn().mockRejectedValue(new ApiError(422, '/issues/i1', problem));
    const closed = { ...concern, status: 'CLOSED' as const };
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: () => Promise.resolve(page([closed])), updateIssue }));
    fireEvent.click(await screen.findByText('Crane clash'));
    fireEvent.click(await screen.findByRole('button', { name: 'Reopen issue' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(sentence);
    expect(alert.getAttribute('data-tone')).toBe('danger');
    expect(screen.getByRole('button', { name: 'Reopen issue' })).toBeTruthy();
  });

  it('opens an existing issue read-only for an engineer, who may still create issues', async () => {
    const engineer = meOf('ENGINEER', { permissions: ['issues:read', 'issues:write'] });
    renderWithApi(
      <IssuesPage />,
      fakeClient({ listIssues: (query) => byType(query), getMe: () => Promise.resolve(engineer) }),
    );
    expect(await screen.findByRole('button', { name: /New issue/ })).toBeTruthy();
    fireEvent.click(await screen.findByText('Crane clash'));
    expect(await screen.findByText('You can view this issue but not change it.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Close issue|Reopen issue/ })).toBeNull();
  });

  it('lets an administrator edit, close and reopen an existing issue', async () => {
    const admin = meOf('ADMIN', { permissions: ['issues:read', 'issues:write', 'issues:manage'] });
    renderWithApi(
      <IssuesPage />,
      fakeClient({ listIssues: (query) => byType(query), getMe: () => Promise.resolve(admin) }),
    );
    fireEvent.click(await screen.findByText('Crane clash'));
    expect(await screen.findByRole('button', { name: 'Save changes' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close issue' })).toBeTruthy();
    expect((screen.getByLabelText(/Title/) as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByText('You can view this issue but not change it.')).toBeNull();
  });

  it('opens an issue read-only for a user without issues:write', async () => {
    const viewer = meOf('VIEWER', { permissions: ['issues:read'] });
    renderWithApi(
      <IssuesPage />,
      fakeClient({ listIssues: (query) => byType(query), getMe: () => Promise.resolve(viewer) }),
    );
    fireEvent.click(await screen.findByText('Crane clash'));
    expect(await screen.findByText('You can view this issue but not change it.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Close issue|Reopen issue/ })).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Status' })).getByText('Open')).toBeTruthy();
    expect((screen.getByLabelText(/Title/) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0);
  });

  it('creates an issue on the active sheet', async () => {
    const createIssue = vi.fn().mockResolvedValue({ ...impact, id: 'i9' });
    renderWithApi(
      <IssuesPage />,
      fakeClient({ listIssues: (query) => byType(query), createIssue }),
    );
    fireEvent.click(await screen.findByRole('tab', { name: 'Impact log' }));
    fireEvent.click(await screen.findByRole('button', { name: 'New issue' }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).queryByLabelText(/Status/)).toBeNull();
    expect(within(drawer).getByText('A new issue starts as Open.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Create issue' }));
    expect(await screen.findByText('Enter a title.')).toBeTruthy();
    expect(createIssue).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: ' Slab delay ' } });
    fireEvent.change(screen.getByLabelText(/Risk/), { target: { value: 'High' } });
    clickTwice(screen.getByRole('button', { name: 'Create issue' }));
    await waitFor(() =>
      expect(createIssue).toHaveBeenCalledWith({
        type: 'IMPACT',
        title: 'Slab delay',
        buildingCodes: [],
        risk: 'High',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(createIssue).toHaveBeenCalledTimes(1);
  });

  it('offers no New issue button and no create hint to a viewer', async () => {
    const viewer = meOf('VIEWER', { permissions: ['issues:read'] });
    renderWithApi(
      <IssuesPage />,
      fakeClient({ listIssues: () => Promise.resolve(page([])), getMe: () => Promise.resolve(viewer) }),
    );
    expect(await screen.findByText('No issues yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New issue' })).toBeNull();
  });

  it('validates the title and does not call the API', async () => {
    const updateIssue = vi.fn();
    renderWithApi(
      <IssuesPage />,
      fakeClient({ listIssues: (query) => byType(query), updateIssue }),
    );
    fireEvent.click(await screen.findByText('Crane clash'));
    fireEvent.change(await screen.findByLabelText(/Title/), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Enter a title.')).toBeTruthy();
    expect(updateIssue).not.toHaveBeenCalled();
  });

  it('says in plain words that a title is too long, and drops the message once the title is edited', async () => {
    const updateIssue = vi.fn();
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: (query) => byType(query), updateIssue }));
    fireEvent.click(await screen.findByText('Crane clash'));
    fireEvent.change(await screen.findByLabelText(/Title/), { target: { value: 'x'.repeat(201) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Use at most 200 characters.')).toBeTruthy();
    expect(updateIssue).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: 'Crane clash, east' } });
    expect(screen.queryByText('Use at most 200 characters.')).toBeNull();
  });
});
