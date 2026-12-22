import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickTwice } from '@/shared/api/test-click-twice';
import { ADMIN, WRITER, draft, lesson, lessonPage as page, renderPage } from './test-utils';

afterEach(cleanup);

describe('Lessons learned', () => {
  it('lists lessons by year with their takeaway, and reads one in place, read-only for a viewer', async () => {
    renderPage();
    const list = await screen.findByRole('list', { name: 'Lessons' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('heading', { name: '2026' })).toBeTruthy();
    expect(within(list).getAllByText('Next time')).toHaveLength(2);
    // The date once per lesson, in the gutter under its year heading (no hover-only tooltip); the meta is the author only.
    expect(within(list).getAllByText('by Sara Admin')).toHaveLength(2);
    expect(within(list).queryByText(/14 Sep\w* 2026/)).toBeNull();
    expect(list.querySelector('time[datetime="2026-09-14"]')?.hasAttribute('title')).toBe(false);
    // The rows use the page width; only the open lesson's text keeps a reading measure.
    expect(list.className).not.toContain('max-w');
    // Closed rows hide the full text from assistive technology; nothing opens as a dialog.
    expect(screen.queryByRole('region', { name: 'Order glazing early' })).toBeNull();
    const toggle = within(list).getByRole('button', { name: /^Order glazing early Next time / });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const row = await screen.findByRole('region', { name: 'Order glazing early' });
    expect(within(row).getByText('Glazing arrived six weeks late.')).toBeTruthy();
    expect(row.firstElementChild?.className).toContain('max-w-[45rem]');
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
    // No tagline under the title.
    expect(screen.queryByText('What we learned, and what to do next time.')).toBeNull();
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

describe('Lessons learned: writing', () => {
  it('checks the form with the API schema, then adds a company-wide lesson', async () => {
    const createLesson = vi.fn((input: { title: string }) => Promise.resolve({ ...lesson, ...input }));
    renderPage({ createLesson }, WRITER);
    fireEvent.click(await screen.findByRole('button', { name: 'New lesson' }));
    const dialog = await screen.findByRole('dialog', { name: 'New lesson' });
    expect(within(dialog).queryByLabelText(/^Project/)).toBeNull();
    expect(within(dialog).getByText(/starts as a draft that only you see/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save lesson' }));
    expect(createLesson).not.toHaveBeenCalled();
    expect(await within(dialog).findByText('Enter the title.')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Pour slabs in the morning' } });
    fireEvent.change(within(dialog).getByLabelText(/^Description/), { target: { value: 'Afternoon pours cracked.' } });
    fireEvent.change(within(dialog).getByLabelText(/^Recommendation/), { target: { value: 'Pour before 11:00.' } });
    clickTwice(within(dialog).getByRole('button', { name: 'Save lesson' }));
    expect(await screen.findByText('Lesson saved')).toBeTruthy();
    expect(createLesson).toHaveBeenCalledTimes(1);
    expect(createLesson.mock.calls[0]?.[0]).toMatchObject({
      title: 'Pour slabs in the morning',
      description: 'Afternoon pours cracked.',
      recommendation: 'Pour before 11:00.',
    });
  });

  it('the author edits a draft from its detail', async () => {
    const updateLesson = vi.fn((_id: string, input: { title?: string }) => Promise.resolve({ ...lesson, ...input }));
    renderPage({ updateLesson, listLessons: () => Promise.resolve(page([draft])) }, WRITER);
    fireEvent.click(await screen.findByRole('button', { name: /^Order glazing early Next time / }));
    fireEvent.click(within(await screen.findByRole('region', { name: 'Order glazing early' })).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit lesson' });
    expect(within(dialog).queryByLabelText(/^Project/)).toBeNull();
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Order glazing sooner' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save lesson' }));
    await waitFor(() => expect(updateLesson).toHaveBeenCalledWith('l1', expect.objectContaining({ title: 'Order glazing sooner' })));
  });

  it('an admin deletes a lesson only after the confirm dialog', async () => {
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
