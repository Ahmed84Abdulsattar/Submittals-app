import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IssueListQuery, IssueUpdate } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { meOf } from '@/shared/session/test-utils';
import { IssuesPage } from './issues-page';
import { concern, fakeClient, impact, page, renderWithApi } from './test-utils';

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
    const options = within(filter).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['All statuses', 'Open', 'Closed', 'Reopened']);
    fireEvent.change(filter, { target: { value: 'CLOSED' } });
    await waitFor(() => expect(listIssues).toHaveBeenLastCalledWith(expect.objectContaining({ status: ['CLOSED'], page: 1 })));
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByText('Crane clash')).toBeTruthy();
    expect((screen.getByRole('combobox', { name: 'Status' }) as HTMLSelectElement).value).toBe('');
  });

  it('shows an empty state when there are no issues', async () => {
    renderWithApi(<IssuesPage />, fakeClient({ listIssues: () => Promise.resolve(page([])) }));
    expect(await screen.findByText('No issues yet')).toBeTruthy();
    expect(screen.getByText('Issues are added here in the app.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'New issue' })).toHaveLength(1);
  });

  it('is company-wide: no project picker, project column or project name, and no project calls', async () => {
    const listIssues = vi.fn((query?: IssueListQuery) => byType(query));
    renderWithApi(<IssuesPage />, fakeClient({ listIssues }));
    expect(await screen.findByText('Crane clash')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Issues' })).toBeTruthy();
    expect(screen.queryByLabelText(/Project/)).toBeNull();
    expect(screen.queryByRole('columnheader', { name: /Project/ })).toBeNull();
    expect(screen.queryByText(/Project i128/)).toBeNull();
    expect(listIssues).toHaveBeenCalledWith(expect.objectContaining({ type: ['CONCERN'] }));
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
    expect((await screen.findByRole('alert')).textContent).toContain(sentence);
    expect(screen.getByRole('button', { name: 'Reopen issue' })).toBeTruthy();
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
    expect(within(drawer).queryByLabelText(/Project/)).toBeNull();
    expect(within(drawer).queryByLabelText(/Status/)).toBeNull();
    expect(within(drawer).getByText('A new issue starts as Open.')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Create issue' }));
    expect(await screen.findByText('Enter a title.')).toBeTruthy();
    expect(createIssue).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Title/), { target: { value: ' Slab delay ' } });
    fireEvent.change(screen.getByLabelText(/Risk/), { target: { value: 'High' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create issue' }));
    await waitFor(() =>
      expect(createIssue).toHaveBeenCalledWith({
        type: 'IMPACT',
        title: 'Slab delay',
        buildingCodes: [],
        risk: 'High',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
});
