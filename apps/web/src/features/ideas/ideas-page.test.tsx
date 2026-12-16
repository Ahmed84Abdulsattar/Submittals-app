import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Idea, IdeaComment, IdeaListQuery, IdeaPage, Permission } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { renderScreen } from '@/shared/filters/test-utils';
import { IdeasPage } from './ideas-page';

afterEach(cleanup);

const idea: Idea = {
  id: 'i1',
  title: 'One shared sample room',
  description: 'Reuse approved samples on every project.',
  category: 'Materials',
  status: 'NEW',
  statusNote: null,
  author: { id: 'u1', name: 'Test user' },
  voteCount: 2,
  commentCount: 1,
  votedByMe: false,
  canEdit: true,
  canDelete: true,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
};
const accepted: Idea = {
  ...idea,
  id: 'i2',
  title: 'Weekly call on late drawings',
  category: null,
  status: 'ACCEPTED',
  statusNote: 'Starts next month.',
  author: { id: 'u2', name: 'Omar Lead' },
  voteCount: 1,
  commentCount: 0,
  canEdit: false,
  canDelete: false,
};
const comment: IdeaComment = {
  id: 'c1',
  ideaId: 'i1',
  text: 'This saves courier trips.',
  author: { id: 'u2', name: 'Omar Lead' },
  canDelete: false,
  createdAt: '2026-12-02T09:30:00.000Z',
};

const page = (items: Idea[]): IdeaPage => ({ items, page: 1, pageSize: 12, total: items.length, totalPages: 1 });
const VIEWER: readonly Permission[] = ['projects:read'];
const WRITER: readonly Permission[] = ['projects:read', 'ideas:write'];
const ADMIN: readonly Permission[] = ['projects:read', 'ideas:write', 'ideas:review'];

function renderPage(overrides: Parameters<typeof renderScreen>[1] = {}, permissions = WRITER) {
  return renderScreen(
    <IdeasPage />,
    {
      listIdeas: () => Promise.resolve(page([idea, accepted])),
      listIdeaComments: () => Promise.resolve({ items: [comment] }),
      ...overrides,
    },
    permissions,
  );
}

/** Opens an idea in place and returns its region. */
async function open(title: string): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: title }));
  return screen.findByRole('region', { name: title });
}

describe('Ideas board', () => {
  it('lists ideas with votes, status words and comment counts, and reads one in place with its comments', async () => {
    const listIdeas = vi.fn<(query?: IdeaListQuery) => Promise<IdeaPage>>(() => Promise.resolve(page([idea, accepted])));
    renderPage({ listIdeas });
    const list = await screen.findByRole('list', { name: 'Ideas' });
    const [first, second] = within(list).getAllByRole('listitem');
    expect(listIdeas).toHaveBeenCalledWith(expect.objectContaining({ sort: { field: 'votes', direction: 'desc' } }));
    expect(within(first as HTMLElement).getByText('New')).toBeTruthy();
    expect(within(first as HTMLElement).getByText('1 comment')).toBeTruthy();
    expect(within(second as HTMLElement).getByText('Accepted')).toBeTruthy();
    expect(within(second as HTMLElement).getByText('0 comments')).toBeTruthy();
    const region = await open('One shared sample room');
    expect(within(region).getByText('Reuse approved samples on every project.')).toBeTruthy();
    expect(await within(region).findByText('This saves courier trips.')).toBeTruthy();
    const other = await open('Weekly call on late drawings');
    expect(within(other).getByText('Starts next month.')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Weekly call on late drawings' })).toBeNull());
    expect(document.activeElement?.getAttribute('data-idea-toggle')).toBe('i2');
  });

  it('gives viewers no write controls: the vote count is text, no form, no buttons', async () => {
    renderPage({ listIdeas: () => Promise.resolve(page([{ ...idea, canEdit: false, canDelete: false }])) }, VIEWER);
    const region = await open('One shared sample room');
    expect(await within(region).findByText('This saves courier trips.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'New idea' })).toBeNull();
    expect(screen.queryByRole('button', { name: /vote for/ })).toBeNull();
    expect(within(region).queryByRole('button')).toBeNull();
    expect(within(region).queryByRole('textbox')).toBeNull();
  });

  it('votes and takes the vote back with a toggle button that shows the count', async () => {
    const setIdeaVote = vi.fn((_id: string, voted: boolean) =>
      Promise.resolve({ ...idea, votedByMe: voted, voteCount: voted ? 3 : 2 }),
    );
    renderPage({ setIdeaVote });
    const button = await screen.findByRole('button', { name: '2 votes, vote for "One shared sample room"' });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'));
    expect(button.textContent).toBe('3 votes');
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('false'));
    expect(setIdeaVote.mock.calls).toEqual([['i1', true], ['i1', false]]);
  });

  it('searches the title, filters by status and orders by newest', async () => {
    const listIdeas = vi.fn<(query?: IdeaListQuery) => Promise<IdeaPage>>(() => Promise.resolve(page([idea])));
    renderPage({ listIdeas });
    await screen.findByRole('list', { name: 'Ideas' });
    fireEvent.change(screen.getByLabelText('Search ideas'), { target: { value: 'sample' } });
    await waitFor(() => expect(listIdeas).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'sample', page: 1 })));
    fireEvent.click(screen.getByRole('button', { name: /^Filters/ }));
    fireEvent.change(await screen.findByLabelText('Status'), { target: { value: 'DONE' } });
    await waitFor(() => expect(listIdeas).toHaveBeenLastCalledWith(expect.objectContaining({ status: ['DONE'] })));
    fireEvent.click(screen.getByText('Newest'));
    await waitFor(() =>
      expect(listIdeas).toHaveBeenLastCalledWith(expect.objectContaining({ sort: { field: 'createdAt', direction: 'desc' } })),
    );
  });

  it('explains an empty board, an empty filter result and a failure with a retry', async () => {
    renderPage({ listIdeas: () => Promise.resolve(page([])) });
    expect(await screen.findByText('No ideas yet')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search ideas'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No ideas match these filters')).toBeTruthy();
    cleanup();
    renderPage({ listIdeas: () => Promise.reject(new Error('boom')) });
    expect(await screen.findByText('We could not load this screen', undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Ideas board: writing', () => {
  it('checks the form with the API schema, then posts the idea', async () => {
    const createIdea = vi.fn(() => Promise.resolve(idea));
    renderPage({ createIdea });
    fireEvent.click(await screen.findByRole('button', { name: 'New idea' }));
    const dialog = await screen.findByRole('dialog', { name: 'New idea' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Post idea' }));
    expect(await within(dialog).findByText('Enter the title.')).toBeTruthy();
    expect(createIdea).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Shared crane plan' } });
    fireEvent.change(within(dialog).getByLabelText(/^Description/), { target: { value: 'One plan for all towers.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Post idea' }));
    await waitFor(() =>
      expect(createIdea).toHaveBeenCalledWith({ title: 'Shared crane plan', description: 'One plan for all towers.', category: null }),
    );
    expect(await screen.findByText('Idea posted')).toBeTruthy();
  });

  it('edits an idea, and shows why when it was accepted meanwhile', async () => {
    const problem = { type: 'about:blank', title: 'Conflict', status: 409, code: 'CONFLICT' as const, detail: 'This idea is being handled.' };
    const updateIdea = vi.fn(() => Promise.reject(new ApiError(409, '/ideas/i1', problem)));
    renderPage({ updateIdea });
    fireEvent.click(within(await open('One shared sample room')).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit idea' });
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'One sample room' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save idea' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('This idea is being handled.');
    expect(updateIdea).toHaveBeenCalledWith('i1', expect.objectContaining({ title: 'One sample room', category: 'Materials' }));
  });

  it('offers Edit and Delete only where the API allows them, and deletes after the confirm dialog', async () => {
    const deleteIdea = vi.fn(() => Promise.resolve());
    renderPage({ deleteIdea });
    const locked = await open('Weekly call on late drawings');
    expect(within(locked).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(within(locked).queryByRole('button', { name: 'Delete' })).toBeNull();
    fireEvent.click(within(await open('One shared sample room')).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete "One shared sample room"?' });
    expect(deleteIdea).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete idea' }));
    await waitFor(() => expect(deleteIdea).toHaveBeenCalledWith('i1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('posts a comment and deletes my own after the confirm dialog', async () => {
    const mine: IdeaComment = { ...comment, id: 'c2', text: 'Mine', author: idea.author, canDelete: true };
    const addIdeaComment = vi.fn(() => Promise.resolve(mine));
    const deleteIdeaComment = vi.fn(() => Promise.resolve());
    renderPage({ addIdeaComment, deleteIdeaComment, listIdeaComments: () => Promise.resolve({ items: [comment, mine] }) });
    const region = await open('One shared sample room');
    expect(await within(region).findAllByRole('button', { name: /^Delete comment by/ })).toHaveLength(1);
    const field = within(region).getByLabelText('Add a comment');
    fireEvent.change(field, { target: { value: '  Good one ' } });
    fireEvent.click(within(region).getByRole('button', { name: 'Post comment' }));
    await waitFor(() => expect(addIdeaComment).toHaveBeenCalledWith('i1', { text: 'Good one' }));
    await waitFor(() => expect((field as HTMLTextAreaElement).value).toBe(''));
    fireEvent.click(within(region).getByRole('button', { name: /^Delete comment by Test user/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete this comment?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete comment' }));
    await waitFor(() => expect(deleteIdeaComment).toHaveBeenCalledWith('i1', 'c2'));
  });

  it('lets only an admin set the status with a note', async () => {
    const setIdeaStatus = vi.fn(() => Promise.resolve(accepted));
    renderPage({ setIdeaStatus });
    expect(within(await open('One shared sample room')).queryByRole('form', { name: 'Set the status' })).toBeNull();
    cleanup();
    renderPage({ setIdeaStatus }, ADMIN);
    const form = within(await open('One shared sample room')).getByRole('form', { name: 'Set the status' });
    const save = within(form).getByRole('button', { name: 'Save status' });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(form).getByLabelText('New status'), { target: { value: 'REJECTED' } });
    fireEvent.change(within(form).getByLabelText(/^Note/), { target: { value: 'Too costly' } });
    fireEvent.click(save);
    await waitFor(() => expect(setIdeaStatus).toHaveBeenCalledWith('i1', { status: 'REJECTED', note: 'Too costly' }));
    expect(await screen.findByText('Status saved')).toBeTruthy();
  });
});
