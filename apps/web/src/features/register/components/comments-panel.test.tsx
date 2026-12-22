import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CommentListQuery, SubmittalComment, SubmittalCommentPage } from '@innovo/contracts';
import { TECHNICAL_MANAGER, renderRegister, sessionMethods } from '../test/harness';

vi.mock('next/navigation', async () => (await import('../test/navigation-mock')).navigationMock);

afterEach(cleanup);

const comment = (n: number): SubmittalComment => ({
  id: `c${n}`,
  submittalId: 's1',
  author: { id: 'u2', name: 'Sara' },
  body: `Note ${n}`,
  createdAt: new Date(Date.UTC(2026, 8, 1, 8, n)).toISOString(),
});

/** The server's paging: page 1 is the latest comments, each page oldest to newest (contracts, collaboration). */
function serverOf(thread: SubmittalComment[]) {
  return (_p: string, _s: string, query?: CommentListQuery): Promise<SubmittalCommentPage> => {
    const { page = 1, pageSize = 50 } = query ?? {};
    const end = thread.length - (page - 1) * pageSize;
    const items = thread.slice(Math.max(0, end - pageSize), Math.max(0, end));
    return Promise.resolve({ items, page, pageSize, total: thread.length, totalPages: Math.max(1, Math.ceil(thread.length / pageSize)) });
  };
}

async function openComments(): Promise<HTMLElement> {
  const tr = (await screen.findByText('SD-ARC-001')).closest('tr') as HTMLElement;
  fireEvent.keyDown(tr, { key: 'Enter' });
  const dialog = await screen.findByRole('dialog', { name: 'SD-ARC-001' });
  fireEvent.click(within(dialog).getByRole('tab', { name: 'Comments' }));
  return dialog;
}

const shown = (dialog: HTMLElement) =>
  within(within(dialog).getByRole('list', { name: 'Comments' })).getAllByText(/^Note \d+$/).map((p) => p.textContent);

describe('comments of a row', () => {
  it('shows the latest comments, and "Show older comments" adds the page before them above', async () => {
    const thread = Array.from({ length: 120 }, (_, i) => comment(i + 1));
    const listComments = vi.fn(serverOf(thread));
    renderRegister({ listComments });
    const dialog = await openComments();
    await within(dialog).findByText('Note 120');
    expect(shown(dialog)).toHaveLength(50);
    expect(shown(dialog)[0]).toBe('Note 71');
    expect(within(dialog).getByText('Showing the latest 50 of 120 comments')).toBeTruthy();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Show older comments' }));
    await within(dialog).findByText('Note 21');
    expect(listComments).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), { page: 2, pageSize: 50 });
    // What was shown stays, under the older ones, in reading order.
    expect(shown(dialog)).toEqual(thread.slice(20).map((c) => c.body));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Show older comments' }));
    await within(dialog).findByText('Note 1');
    expect(shown(dialog)).toEqual(thread.map((c) => c.body));
    expect(within(dialog).queryByRole('button', { name: 'Show older comments' })).toBeNull();
  });

  it('shows a comment just posted at the end, also on a row with more comments than one page', async () => {
    const thread = Array.from({ length: 60 }, (_, i) => comment(i + 1));
    const addComment = vi.fn((_p: string, _s: string, input: { body: string }) => {
      const added = { ...comment(61), body: input.body };
      thread.push(added);
      return Promise.resolve(added);
    });
    renderRegister({ ...sessionMethods(TECHNICAL_MANAGER), listComments: serverOf(thread), addComment });
    const dialog = await openComments();
    await within(dialog).findByText('Note 60');
    fireEvent.change(within(dialog).getByLabelText('Comment'), { target: { value: 'Note 61' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add comment' }));
    await within(dialog).findByText('Note 61');
    await waitFor(() => expect(shown(dialog).at(-1)).toBe('Note 61'));
    expect(within(dialog).getByText('Showing the latest 50 of 61 comments')).toBeTruthy();
  });

  it('says so when the older comments cannot be loaded, keeps what is shown, and Retry brings them', async () => {
    const thread = Array.from({ length: 60 }, (_, i) => comment(i + 1));
    const answer = serverOf(thread);
    let down = true;
    const listComments = vi.fn((p: string, s: string, query?: CommentListQuery) =>
      (query?.page ?? 1) > 1 && down ? Promise.reject(new Error('offline')) : answer(p, s, query),
    );
    renderRegister({ listComments });
    const dialog = await openComments();
    await within(dialog).findByText('Note 60');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Show older comments' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('Older comments could not be loaded.');
    expect(shown(dialog)).toHaveLength(50);
    expect(within(dialog).queryByText('Could not load the comments')).toBeNull();

    down = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    await within(dialog).findByText('Note 1');
    expect(shown(dialog)).toEqual(thread.map((c) => c.body));
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('has no "Show older comments" when every comment fits', async () => {
    renderRegister({ listComments: serverOf([comment(1), comment(2)]) });
    const dialog = await openComments();
    await within(dialog).findByText('Note 2');
    expect(within(dialog).queryByRole('button', { name: 'Show older comments' })).toBeNull();
    expect(within(dialog).queryByText(/^Showing the latest/)).toBeNull();
  });
});
