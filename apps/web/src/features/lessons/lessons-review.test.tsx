import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Lesson, LessonChange, LessonListQuery } from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { ADMIN, READER, WRITER, draft, lesson, lessonPage, older, renderPage, returned, waiting } from './test-utils';

afterEach(cleanup);

const change: LessonChange = {
  title: lesson.title,
  date: lesson.date,
  description: lesson.description,
  recommendation: 'Release the order two weeks before the shop drawings.',
  status: 'IN_REVIEW',
  proposedBy: { id: 'u5', name: 'Elena Engineer' },
  proposedAt: '2026-10-01T08:00:00.000Z',
  reviewNote: null,
};
const proposal: Lesson = { ...lesson, changePending: true, pendingChange: change };
const mine: Lesson = { ...proposal, pendingChange: { ...change, proposedBy: { id: 'u1', name: 'Sara Admin' } } };
/** As the API sends somebody else's proposal to a writer: that there is one, not its text. */
const hidden: Lesson = { ...lesson, changePending: true };

const showing = (...items: Lesson[]) => ({ listLessons: () => Promise.resolve(lessonPage(items)) });

/** Opens the first lesson and returns its detail. */
async function openFirst(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: /^Order glazing early Next time / }));
  return screen.findByRole('region', { name: 'Order glazing early' });
}
const buttons = (scope: HTMLElement) => within(scope).queryAllByRole('button').map((b) => b.textContent);

describe('Lessons learned: status in the list (ADR-0022)', () => {
  it.each([
    [draft, 'Draft'],
    [waiting, 'Waiting for review'],
    [returned, 'Changes requested'],
    [lesson, 'Approved'],
  ])('writes the status of a lesson as a word', async (item, word) => {
    renderPage(showing(item));
    const list = await screen.findByRole('list', { name: 'Lessons' });
    expect(within(list).getAllByText(word, { selector: 'li span' }).length).toBeGreaterThan(0);
    expect(within(list).queryByText('Change pending')).toBeNull();
  });

  it('says on an approved lesson that a change is pending, and who approved the text', async () => {
    renderPage(showing(hidden));
    const row = await openFirst();
    expect(screen.getByText('Change pending')).toBeTruthy();
    expect(within(row).getByText(/^Approved by Amira Admin on 16 Sep 2026/)).toBeTruthy();
    expect(within(row).queryByText('Proposed change')).toBeNull();
  });
});

describe('Lessons learned: the buttons follow the review rules', () => {
  it.each<[string, Lesson, typeof ADMIN, string[]]>([
    ['viewer, approved', lesson, READER, []],
    ['author, draft', draft, WRITER, ['Submit for review', 'Edit', 'Delete']],
    // Owner rule 21 Dec 2026: once in review, only an administrator deletes it.
    ['author, waiting', waiting, WRITER, []],
    ['author, returned', returned, WRITER, ['Submit for review', 'Edit', 'Delete']],
    ['writer, approved', lesson, WRITER, ['Propose a change']],
    ['writer, somebody else proposed', hidden, WRITER, []],
    ['proposer', mine, WRITER, ['Revise the change', 'Withdraw the change']],
    // ... while an administrator still deletes it there.
    ['admin, waiting', waiting, ADMIN, ['Approve', 'Return', 'Delete']],
    ['admin, waiting change', proposal, ADMIN, ['Approve change', 'Return change', 'Withdraw the change', 'Delete']],
  ])('%s', async (_who, item, permissions, expected) => {
    renderPage(showing(item), permissions);
    const row = await openFirst();
    await waitFor(() => expect(buttons(row)).toEqual(expected));
  });

  it('only admins get the waiting filter', async () => {
    renderPage({}, WRITER);
    await screen.findByRole('button', { name: 'New lesson' });
    expect(screen.queryByRole('button', { name: /^Waiting for review/ })).toBeNull();
  });
});

describe('Lessons learned: author', () => {
  it('submits a draft for review and keeps the keyboard focus on the lesson', async () => {
    const submitLesson = vi.fn(() => Promise.resolve(waiting));
    renderPage({ ...showing(draft), submitLesson }, WRITER);
    const row = await openFirst();
    fireEvent.click(await within(row).findByRole('button', { name: 'Submit for review' }));
    expect(await screen.findByText('Submitted for review')).toBeTruthy();
    expect(submitLesson).toHaveBeenCalledWith('l1');
    expect(document.activeElement?.getAttribute('data-lesson-toggle')).toBe('l1');
  });

  it('reads the note on a returned lesson, with who returned it', async () => {
    renderPage(showing(returned), WRITER);
    const row = await openFirst();
    expect(within(row).getByText('Say which facade.')).toBeTruthy();
    expect(within(row).getByText(/by Amira Admin on 16 Sep 2026/)).toBeTruthy();
  });

  it('proposes a change: refuses an unchanged text, then sends the whole new text', async () => {
    const proposeLessonChange = vi.fn(() => Promise.resolve(mine));
    renderPage({ ...showing(lesson), proposeLessonChange }, WRITER);
    fireEvent.click(await within(await openFirst()).findByRole('button', { name: 'Propose a change' }));
    const dialog = await screen.findByRole('dialog', { name: 'Propose a change' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send for review' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toContain('Nothing changed');
    expect(alert.getAttribute('data-tone')).toBe('danger');
    expect(proposeLessonChange).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/^Recommendation/), { target: { value: 'Order in week one.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send for review' }));
    const { title, date, description } = lesson;
    await waitFor(() =>
      expect(proposeLessonChange).toHaveBeenCalledWith('l1', { title, date, description, recommendation: 'Order in week one.' }),
    );
    expect(await screen.findByText('Change sent for review')).toBeTruthy();
  });

  it('withdraws the proposed change only after the confirm dialog', async () => {
    const withdrawLessonChange = vi.fn(() => Promise.resolve(lesson));
    renderPage({ ...showing(mine), withdrawLessonChange }, WRITER);
    fireEvent.click(await within(await openFirst()).findByRole('button', { name: 'Withdraw the change' }));
    const confirm = await screen.findByRole('dialog', { name: 'Withdraw the change to "Order glazing early"?' });
    expect(withdrawLessonChange).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Withdraw change' }));
    await waitFor(() => expect(withdrawLessonChange).toHaveBeenCalledWith('l1'));
  });
});

describe('Lessons learned: reviewer', () => {
  it('filters what is waiting, with the count', async () => {
    const listLessons = vi.fn((query?: LessonListQuery) =>
      Promise.resolve(lessonPage(query?.review === 'waiting' ? [waiting, proposal] : [lesson, older])),
    );
    renderPage({ listLessons }, ADMIN);
    const filter = await screen.findByRole('button', { name: 'Waiting for review (2)' });
    expect(filter.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(filter);
    expect(filter.getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(listLessons).toHaveBeenLastCalledWith(expect.objectContaining({ review: 'waiting', pageSize: 12 })));
  });

  it('says when nothing is waiting', async () => {
    renderPage({ listLessons: () => Promise.resolve(lessonPage([])) }, ADMIN);
    fireEvent.click(await screen.findByRole('button', { name: 'Waiting for review (0)' }));
    expect(await screen.findByText('Nothing is waiting for review')).toBeTruthy();
  });

  it('shows the approved and the proposed text of the changed fields only, under their own labels', async () => {
    renderPage(showing(proposal), ADMIN);
    const block = within(await openFirst()).getByRole('region', { name: 'Proposed change' });
    expect(within(block).getByText('by Elena Engineer on 1 Oct 2026 · 12:00')).toBeTruthy();
    expect(within(block).getAllByRole('heading', { level: 5 }).map((h) => h.textContent)).toEqual(['Recommendation']);
    expect(within(block).getAllByRole('term').map((t) => t.textContent)).toEqual(['Approved text', 'Proposed text']);
    expect(within(block).getAllByRole('definition').map((d) => d.textContent)).toEqual([
      'Release the order with the shop drawings.',
      'Release the order two weeks before the shop drawings.',
    ]);
  });

  it('approves the lesson that was read', async () => {
    const reviewLesson = vi.fn(() => Promise.resolve(lesson));
    renderPage({ ...showing(waiting), reviewLesson }, ADMIN);
    fireEvent.click(await within(await openFirst()).findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Lesson approved')).toBeTruthy();
    expect(reviewLesson).toHaveBeenCalledWith('l1', { decision: 'approve', expectedUpdatedAt: waiting.updatedAt });
  });

  it('returns a lesson only with a note', async () => {
    const reviewLesson = vi.fn(() => Promise.resolve(returned));
    renderPage({ ...showing(waiting), reviewLesson }, ADMIN);
    fireEvent.click(await within(await openFirst()).findByRole('button', { name: 'Return' }));
    const dialog = await screen.findByRole('dialog', { name: 'Return "Order glazing early"' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Return with note' }));
    expect(await within(dialog).findByText('Write what must change.')).toBeTruthy();
    expect(reviewLesson).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/^What must change/), { target: { value: 'Which facade?' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Return with note' }));
    await waitFor(() =>
      expect(reviewLesson).toHaveBeenCalledWith('l1', { decision: 'return', note: 'Which facade?', expectedUpdatedAt: waiting.updatedAt }),
    );
    expect(await screen.findByText('Returned to the author')).toBeTruthy();
  });

  it('says why a decision was refused and reads the lessons again', async () => {
    const detail = 'This lesson has changed since you opened it.';
    const problem = { type: 'about:blank', title: 'Conflict', status: 409, code: 'CONFLICT' as const, detail };
    const listLessons = vi.fn(() => Promise.resolve(lessonPage([waiting])));
    renderPage({ listLessons, reviewLesson: () => Promise.reject(new ApiError(409, '/lessons/l1/review', problem)) }, ADMIN);
    const approve = await within(await openFirst()).findByRole('button', { name: 'Approve' });
    await screen.findByRole('button', { name: 'Waiting for review (1)' });
    const before = listLessons.mock.calls.length;
    fireEvent.click(approve);
    expect(await screen.findByText(detail)).toBeTruthy();
    expect(listLessons.mock.calls.length).toBeGreaterThan(before);
  });
});
