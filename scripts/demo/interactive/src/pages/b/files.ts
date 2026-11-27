/**
 * Files (D32): every log file the app read, grouped by project and log with the version stack (In use on top,
 * Replaced below), or as one list. A file opens its page (lifecycle track, what it did, rows to review);
 * #/files/review lists the rows to review of every project.
 */
import { h, icon } from '../../core/dom';
import { count, dateTime, LOG_LABELS } from '../../core/format';
import { hrefOf, navigate, type PageContext, type PageDef } from '../../core/router';
import { card, emptyState, pageHead, segmented, select, toolbar } from '../../ui';
import { backLink, fileStatusPill, FILE_STATUS, live, originLabel } from './common';
import { renderFileDetail } from './file-detail';
import { allFiles, pendingCount, type FileLine } from './files-data';
import { reviewPanel } from './review-rows';
import type { Decision } from './files-data';

interface Filters {
  project: string;
  log: string;
  status: string;
  view: 'grouped' | 'list';
}

function countsCell(f: FileLine): HTMLElement {
  return h('span', { class: 'b-counts' },
    h('span', { class: f.added > 0 ? 'b-added' : undefined }, `${count(f.added)} added`), ' · ',
    h('span', null, `${count(f.changed)} changed`), ' · ',
    h('span', null, `${count(f.removed)} removed`));
}

function fileRow(f: FileLine, nested: boolean, showProject: boolean): HTMLElement {
  const href = hrefOf(`files/${encodeURIComponent(f.file.id)}`);
  const tr = h('tr', { class: ['clickable', nested && 'b-nested'], tabindex: '0', dataset: { key: f.file.id } },
    h('td', null, h('a', { href, class: 'b-file-name', tabindex: '-1' }, icon('layers', 16), h('span', null, f.file.fileName)),
      showProject ? h('span', { class: 'b-sub' }, `${f.project.code} · ${LOG_LABELS[f.file.logType]}`) : null),
    h('td', null, fileStatusPill(f.status)),
    h('td', { class: 'opt' }, countsCell(f)),
    h('td', { class: 'al-center' }, f.toReview > 0 ? h('span', { class: 'b-count-badge', title: `${f.toReview} rows to review` }, String(f.toReview)) : ''),
    h('td', { class: 'opt' }, h('span', null, dateTime(f.at)), h('span', { class: 'b-sub' }, originLabel(f.file))),
    h('td', { class: 'b-chev-cell' }, h('span', { class: 'b-chev', 'aria-hidden': 'true' }, '›')));
  tr.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('a')) navigate(`files/${encodeURIComponent(f.file.id)}`); });
  tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') navigate(`files/${encodeURIComponent(f.file.id)}`); });
  return tr;
}

/** Grouped: one block per project · log, the file in use first and the versions it replaced indented below. */
export function filesTable(lines: readonly FileLine[], view: 'grouped' | 'list', showProject = true): HTMLElement {
  if (lines.length === 0) return emptyState({ title: 'No files match these filters', text: 'Change the filters to see files again.', icon: 'file' });
  const head = h('thead', { class: 'ui-thead' }, h('tr', null,
    h('th', { scope: 'col' }, 'File'), h('th', { scope: 'col' }, 'Status'), h('th', { scope: 'col', class: 'opt' }, 'Submittals'),
    h('th', { scope: 'col', class: 'al-center' }, 'To review'), h('th', { scope: 'col', class: 'opt' }, 'Uploaded'), h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, 'Open'))));
  let body: HTMLElement[];
  if (view === 'list') {
    body = lines.map((f) => fileRow(f, false, showProject));
  } else {
    const groups = new Map<string, FileLine[]>();
    for (const f of lines) groups.set(`${f.project.id}|${f.file.logType}`, [...(groups.get(`${f.project.id}|${f.file.logType}`) ?? []), f]);
    const order = [...groups.values()].sort((a, b) => `${a[0]?.project.code}${a[0]?.file.logType}`.localeCompare(`${b[0]?.project.code}${b[0]?.file.logType}`));
    body = order.flatMap((group) => {
      const first = group[0];
      if (first === undefined) return [];
      const stack = [...group].sort((a, b) => (a.status === 'IN_USE' ? -1 : b.status === 'IN_USE' ? 1 : b.at.localeCompare(a.at)));
      const title = showProject ? `${first.project.code} ${first.project.name} · ${LOG_LABELS[first.file.logType]}` : LOG_LABELS[first.file.logType];
      return [
        h('tr', { class: 'b-group-row' }, h('th', { colspan: '6', scope: 'rowgroup' }, title)),
        ...stack.map((f, i) => fileRow(f, i > 0, false)),
      ];
    });
  }
  return h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Files' },
    h('table', { class: 'table b-files-table' }, h('caption', { class: 'sr-only' }, 'Files'), head, h('tbody', null, body)));
}

function filterBar(f: Filters, onChange: () => void): HTMLElement {
  const projects = [...new Map(allFiles().map((l) => [l.project.id, l.project])).values()];
  return toolbar(
    select({ label: 'Project', value: f.project, options: [{ value: '', label: 'All projects' }, ...projects.map((p) => ({ value: p.id, label: `${p.code} ${p.name}` }))], onChange: (v) => { f.project = v; onChange(); } }),
    select({ label: 'Log', value: f.log, options: [{ value: '', label: 'All logs' }, ...(['SD', 'MS', 'AB'] as const).map((l) => ({ value: l, label: LOG_LABELS[l] }))], onChange: (v) => { f.log = v; onChange(); } }),
    select({ label: 'Status', value: f.status, options: [{ value: '', label: 'All statuses' }, ...Object.entries(FILE_STATUS).map(([value, m]) => ({ value, label: m.label }))], onChange: (v) => { f.status = v; onChange(); } }),
    h('div', { class: 'field-wrap b-push' }, h('span', { class: 'field-label' }, 'View'),
      segmented<'grouped' | 'list'>({ label: 'View', value: f.view, options: [{ value: 'grouped', label: 'Grouped' }, { value: 'list', label: 'List' }], onChange: (v) => { f.view = v; onChange(); } })));
}

function renderList(ctx: PageContext): void {
  const q = ctx.route.query;
  const f: Filters = { project: q.get('project') ?? '', log: q.get('log') ?? '', status: q.get('status') ?? '', view: q.get('view') === 'list' ? 'list' : 'grouped' };
  let redraw = (): void => undefined;
  redraw = live(ctx, () => {
    const all = allFiles();
    const lines = all.filter((l) => (f.project === '' || l.project.id === f.project) && (f.log === '' || l.file.logType === f.log) && (f.status === '' || l.status === f.status));
    const pending = pendingCount();
    const attention = pending > 0
      ? h('a', { href: hrefOf('files/review'), class: 'b-attention-link' }, icon('alert', 18),
          h('span', null, h('strong', null, `${count(pending)} rows to review`), ' · not counted on dashboards until you accept them'), icon('chevron-right', 16))
      : null;
    return [
      pageHead({ title: 'Files', lead: `${count(all.length)} ${all.length === 1 ? 'file' : 'files'} · Times in UTC` }),
      attention,
      all.length === 0
        ? emptyState({ title: 'No files yet', text: 'Upload an Excel log on the Import page.', icon: 'file', action: h('a', { href: hrefOf('import'), class: 'btn btn-primary' }, 'Go to Import') })
        : card({ flush: true, class: 'b-table-card', body: [h('div', { class: 'b-card-toolbar' }, filterBar(f, () => { ctx.setQuery({ project: f.project, log: f.log, status: f.status, view: f.view === 'list' ? 'list' : null }); redraw(); })), filesTable(lines, f.view)] }),
    ];
  });
}

function renderReview(ctx: PageContext): void {
  const state = { tab: 'PENDING' as Decision, selected: new Set<string>() };
  let redraw = (): void => undefined;
  redraw = live(ctx, () => [
    backLink(hrefOf('files'), 'All files'),
    pageHead({ title: 'Rows to review', lead: 'Rows held back because something is missing are not counted until you accept them. Rows without a Submittal Ref. No. are always skipped. Times in UTC.' }),
    card({ flush: true, class: 'b-table-card', body: reviewPanel({}, state, () => redraw()) }),
  ]);
}

export const filesPage: PageDef = {
  path: 'files',
  title: 'Files',
  render: (ctx) => {
    const id = ctx.route.params[0];
    if (id === undefined) renderList(ctx);
    else if (id === 'review') renderReview(ctx);
    else renderFileDetail(ctx, id);
  },
};
