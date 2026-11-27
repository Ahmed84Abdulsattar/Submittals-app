/**
 * Lessons learned (company-wide): an editorial list grouped by year, newest first. A lesson opens in place to show
 * what happened; an administrator adds, edits or deletes lessons.
 */
import { h, icon } from '../../core/dom';
import type { DemoLesson } from '../../core/data';
import { date } from '../../core/format';
import type { PageContext, PageDef } from '../../core/router';
import { newId, store } from '../../core/store';
import { button, emptyState, openDialog, openDrawer, pageHead, searchField, textField, toast } from '../../ui';
import { live } from './common';

const dayMonth = (iso: string): string =>
  new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function lessonForm(lesson: DemoLesson | null): void {
  const title = textField({ label: 'Title', value: lesson?.title, required: true });
  const when = textField({ label: 'Date', kind: 'date', value: lesson?.date ?? store.data.reportDate, required: true });
  const description = textField({ label: 'Description', kind: 'textarea', value: lesson?.description, required: true, hint: 'What happened.' });
  const recommendation = textField({ label: 'Recommendation', kind: 'textarea', value: lesson?.recommendation, required: true, hint: 'What to do next time.' });
  const error = h('p', { class: 'field-error', role: 'alert', hidden: true });
  const form = h('form', { class: 'b-form', novalidate: true }, title.wrap, when.wrap, description.wrap, recommendation.wrap, error);
  const save = () => {
    const v = { title: title.control.value.trim(), date: when.control.value, description: description.control.value.trim(), recommendation: recommendation.control.value.trim() };
    const missing = (['title', 'date', 'description', 'recommendation'] as const).find((k) => v[k] === '');
    if (missing) {
      error.hidden = false;
      error.textContent = missing === 'date' ? 'Choose a date.' : `Enter the ${missing}.`;
      ({ title, date: when, description, recommendation })[missing].control.focus();
      return;
    }
    const now = new Date().toISOString();
    if (lesson === null) {
      store.update((d) => {
        const admin = d.users.find((u) => u.role === 'ADMIN');
        const author = { id: admin?.id ?? 'admin', name: admin?.name ?? 'Amira Admin' };
        d.lessons.unshift({ id: newId('lesson'), ...v, author, createdAt: now, updatedAt: now });
      });
    } else {
      store.update((d) => {
        const t = d.lessons.find((x) => x.id === lesson.id);
        if (t) Object.assign(t, v, { updatedAt: now });
      });
    }
    toast('Lesson saved');
    drawer.close();
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  const drawer = openDrawer({
    title: lesson ? 'Edit lesson' : 'New lesson',
    subtitle: 'Lessons are shared with every project.',
    body: form,
    footer: [button('Cancel', { onClick: () => drawer.close() }), button('Save lesson', { variant: 'primary', onClick: save })],
  });
  title.control.focus();
}

function confirmDelete(lesson: DemoLesson): void {
  openDialog({
    title: `Delete "${lesson.title}"?`,
    body: h('p', null, 'The lesson is removed for everyone. This cannot be undone.'),
    actions: (close) => [
      button('Keep it', { onClick: close }),
      button('Delete lesson', { variant: 'danger', icon: 'trash', onClick: () => {
        store.update((d) => { const i = d.lessons.findIndex((x) => x.id === lesson.id); if (i >= 0) d.lessons.splice(i, 1); });
        close();
        toast('Lesson deleted');
      } }),
    ],
  });
}

function lessonRow(lesson: DemoLesson, open: boolean, toggle: () => void): HTMLElement {
  const detailId = `lesson-${lesson.id}`;
  return h('article', { class: ['b-lesson', open && 'is-open'] },
    h('p', { class: 'b-lesson-date' }, h('time', { datetime: lesson.date }, dayMonth(lesson.date))),
    h('div', { class: 'b-lesson-main' },
      h('h3', { class: 'b-lesson-title' },
        h('button', { type: 'button', class: 'b-lesson-toggle', 'aria-expanded': String(open), 'aria-controls': detailId, on: { click: toggle } },
          lesson.title, icon(open ? 'chevron-up' : 'chevron-down', 16))),
      h('p', { class: 'b-overline' }, 'Next time'),
      h('p', { class: 'b-lesson-rec' }, lesson.recommendation),
      h('div', { id: detailId, class: 'b-lesson-detail', hidden: !open },
        h('p', { class: 'b-overline' }, 'What happened'),
        h('p', null, lesson.description),
        h('div', { class: 'b-lesson-actions' },
          button('Edit', { icon: 'pencil', size: 'sm', onClick: () => lessonForm(lesson) }),
          button('Delete', { icon: 'trash', size: 'sm', variant: 'ghost', onClick: () => confirmDelete(lesson) }))),
      h('p', { class: 'b-lesson-by' }, `by ${lesson.author.name}`, lesson.updatedAt !== lesson.createdAt ? ` · updated ${date(lesson.updatedAt)}` : '')));
}

function render(ctx: PageContext): void {
  let search = '';
  const openIds = new Set<string>();
  const list = h('div', { class: 'b-lessons' });
  const paintList = () => {
    const all = [...store.data.lessons].sort((a, b) => b.date.localeCompare(a.date));
    const needle = search.trim().toLowerCase();
    const rows = all.filter((l) => needle === '' || `${l.title} ${l.description} ${l.recommendation}`.toLowerCase().includes(needle));
    if (rows.length === 0) {
      list.replaceChildren(all.length === 0
        ? emptyState({ title: 'No lessons yet', text: 'Lessons recorded by an administrator appear here.', icon: 'lessons' })
        : emptyState({ title: 'No lessons match these filters', text: 'Change or clear the search to see lessons again.' }));
      return;
    }
    const years = [...new Set(rows.map((l) => l.date.slice(0, 4)))];
    list.replaceChildren(...years.map((year) =>
      h('section', { class: 'b-year', 'aria-label': year },
        h('h2', { class: 'b-year-title' }, year),
        rows.filter((l) => l.date.startsWith(year)).map((l) => lessonRow(l, openIds.has(l.id), () => {
          if (openIds.has(l.id)) openIds.delete(l.id); else openIds.add(l.id);
          paintList();
          list.querySelector<HTMLElement>(`[aria-controls="lesson-${l.id}"]`)?.focus();
        })))));
  };
  live(ctx, () => {
    paintList();
    return [
      pageHead({
        title: 'Lessons learned',
        lead: 'What we learned, and what to do next time.',
        actions: button('New lesson', { variant: 'primary', icon: 'plus', onClick: () => lessonForm(null) }),
      }),
      h('div', { class: 'b-search-row b-narrow' }, searchField({ label: 'Search lessons', placeholder: 'Search title or recommendation', value: search, onInput: (v) => { search = v; paintList(); } })),
      list,
    ];
  });
}

export const lessonsPage: PageDef = { path: 'lessons', title: 'Lessons learned', render };
