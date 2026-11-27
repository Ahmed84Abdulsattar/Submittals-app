import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Lesson, LessonPage, Permission } from '@innovo/contracts';
import { renderScreen } from '@/shared/filters/test-utils';
import { LessonsPage } from './lessons-page';

afterEach(cleanup);

const lesson: Lesson = {
  id: 'l1',
  title: 'Order glazing early',
  date: '2026-09-14',
  description: 'Glazing arrived six weeks late.',
  recommendation: 'Release the order with the shop drawings.',
  author: { id: 'u1', name: 'Sara Admin' },
  createdAt: '2026-09-15T08:00:00.000Z',
  updatedAt: '2026-09-15T08:00:00.000Z',
};
const older: Lesson = { ...lesson, id: 'l2', title: 'Check crane reach', date: '2026-05-02' };

const page = (items: Lesson[]): LessonPage => ({ items, page: 1, pageSize: 12, total: items.length, totalPages: 1 });
const READER: readonly Permission[] = ['kpis:read'];
const ADMIN: readonly Permission[] = ['kpis:read', 'lessons:write'];

function renderPage(overrides: Parameters<typeof renderScreen>[1] = {}, permissions = READER) {
  return renderScreen(
    <LessonsPage />,
    { listLessons: () => Promise.resolve(page([lesson, older])), ...overrides },
    permissions,
  );
}

describe('Lessons learned', () => {
  it('lists lessons by year with their takeaway, and reads one in place, read-only for non-admins', async () => {
    renderPage();
    const list = await screen.findByRole('list', { name: 'Lessons' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('heading', { name: '2026' })).toBeTruthy();
    expect(within(list).getAllByText('Next time')).toHaveLength(2);
    // The date once per lesson, in the gutter (full date as its tooltip); the meta line is the author only.
    expect(within(list).getAllByText('by Sara Admin')).toHaveLength(2);
    expect(within(list).queryByText(/14 Sep\w* 2026/)).toBeNull();
    expect(list.querySelector('time[datetime="2026-09-14"]')?.getAttribute('title')).toMatch(/^14 Sep\w* 2026$/);
    // Closed rows hide the full text from assistive technology; nothing opens as a dialog.
    expect(screen.queryByRole('region', { name: 'Order glazing early' })).toBeNull();
    const toggle = within(list).getByRole('button', { name: /^Order glazing early Next time / });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const row = await screen.findByRole('region', { name: 'Order glazing early' });
    expect(within(row).getByText('Glazing arrived six weeks late.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New lesson' })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(within(row).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('dims the other lessons while one is open, and Esc closes it again', async () => {
    renderPage();
    const list = await screen.findByRole('list', { name: 'Lessons' });
    fireEvent.click(within(list).getByRole('button', { name: /^Order glazing early Next time / }));
    const [first, second] = within(list).getAllByRole('listitem');
    expect(first?.className).not.toContain('opacity-72');
    expect(second?.className).toContain('opacity-72');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Order glazing early' })).toBeNull());
    expect(document.activeElement?.getAttribute('data-lesson-toggle')).toBe('l1');
  });

  it('marks the search term in the list', async () => {
    renderPage();
    await screen.findByRole('list', { name: 'Lessons' });
    fireEvent.change(screen.getByLabelText('Search lessons'), { target: { value: 'glazing' } });
    await waitFor(() => expect(document.querySelectorAll('mark').length).toBeGreaterThan(0));
    expect(document.querySelector('mark')?.textContent?.toLowerCase()).toBe('glazing');
  });

  it('is company-wide: one list for everyone, no project filter, facet, tag or name', async () => {
    const listLessons = vi.fn(() => Promise.resolve(page([lesson])));
    renderPage({ listLessons });
    const list = await screen.findByRole('list', { name: 'Lessons' });
    expect(screen.queryByLabelText('Project')).toBeNull();
    expect(screen.queryByRole('navigation', { name: /project/i })).toBeNull();
    expect(within(list).queryByText('Project i128')).toBeNull();
    expect(screen.getByText('What we learned, and what to do next time.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search lessons'), { target: { value: 'glazing' } });
    await waitFor(() =>
      expect(listLessons).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'glazing', sort: { field: 'date', direction: 'desc' } })),
    );
    expect(listLessons).not.toHaveBeenCalledWith(expect.objectContaining({ projectIds: expect.anything() }));
  });

  it('explains an empty list, an empty filter result and a failure with a retry', async () => {
    renderPage({ listLessons: () => Promise.resolve(page([])) });
    expect(await screen.findByText('No lessons yet')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Search lessons'), { target: { value: 'zzz' } });
    expect(await screen.findByText('No lessons match these filters')).toBeTruthy();
    cleanup();
    renderPage({ listLessons: () => Promise.reject(new Error('boom')) });
    expect(await screen.findByText('We could not load this screen', undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Lessons learned: admin', () => {
  it('checks the form with the API schema, then adds a company-wide lesson', async () => {
    const createLesson = vi.fn((input: { title: string }) => Promise.resolve({ ...lesson, ...input }));
    renderPage({ createLesson }, ADMIN);
    fireEvent.click(await screen.findByRole('button', { name: 'New lesson' }));
    const dialog = await screen.findByRole('dialog', { name: 'New lesson' });
    expect(within(dialog).queryByLabelText(/^Project/)).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save lesson' }));
    expect(createLesson).not.toHaveBeenCalled();
    expect(await within(dialog).findByText('Enter the title.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Pour slabs in the morning' } });
    fireEvent.change(within(dialog).getByLabelText(/^Description/), { target: { value: 'Afternoon pours cracked.' } });
    fireEvent.change(within(dialog).getByLabelText(/^Recommendation/), { target: { value: 'Pour before 11:00.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save lesson' }));
    await waitFor(() => expect(createLesson).toHaveBeenCalledTimes(1));
    expect(createLesson.mock.calls[0]?.[0]).toMatchObject({
      title: 'Pour slabs in the morning',
      description: 'Afternoon pours cracked.',
      recommendation: 'Pour before 11:00.',
    });
  });

  it('edits a lesson from its detail', async () => {
    const updateLesson = vi.fn((_id: string, input: { title?: string }) => Promise.resolve({ ...lesson, ...input }));
    renderPage({ updateLesson }, ADMIN);
    fireEvent.click(await screen.findByRole('button', { name: /^Order glazing early Next time / }));
    fireEvent.click(within(await screen.findByRole('region', { name: 'Order glazing early' })).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit lesson' });
    expect(within(dialog).queryByLabelText(/^Project/)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Order glazing sooner' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save lesson' }));
    await waitFor(() => expect(updateLesson).toHaveBeenCalledWith('l1', expect.objectContaining({ title: 'Order glazing sooner' })));
  });

  it('deletes a lesson only after the confirm dialog', async () => {
    const deleteLesson = vi.fn(() => Promise.resolve());
    renderPage({ deleteLesson }, ADMIN);
    fireEvent.click(await screen.findByRole('button', { name: /^Order glazing early Next time / }));
    fireEvent.click(within(await screen.findByRole('region', { name: 'Order glazing early' })).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete "Order glazing early"?' });
    expect(deleteLesson).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete lesson' }));
    await waitFor(() => expect(deleteLesson).toHaveBeenCalledWith('l1'));
  });
});
