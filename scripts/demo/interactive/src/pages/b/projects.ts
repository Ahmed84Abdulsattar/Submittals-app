/**
 * Projects (admin): large cards with the project photo, status, the chosen log's file, submittals, last import and
 * members. A project from an unknown Project Code starts Pending (admins only) until an administrator approves it.
 */
import type { LogType } from '@innovo/domain';
import { h, icon } from '../../core/dom';
import type { DemoProject } from '../../core/data';
import { count, dateTime, LOG_LABELS } from '../../core/format';
import { kpiSummary } from '../../core/kpi';
import { hrefOf, navigate, type PageContext, type PageDef } from '../../core/router';
import { store } from '../../core/store';
import { emptyState, pageHead, projectArt } from '../../ui';
import { displayStatus, live, logSwitch } from './common';
import { pendingCount } from './files-data';
import { membersOf, projectStatusPill } from './project-status';
import { renderProjectSettings } from './project-settings';

function projectCard(p: DemoProject, log: LogType): HTMLElement {
  const file = [...p.files].filter((f) => f.logType === log).sort((a, b) => (a.status === 'ACTIVE' ? -1 : b.status === 'ACTIVE' ? 1 : 0))[0];
  const total = kpiSummary({ projectId: p.id, logType: log }).tiles.total;
  const toReview = pendingCount({ projectId: p.id });
  const lastImport = [...p.runs].map((r) => r.startedAt).sort().at(-1) ?? null;
  const href = hrefOf(`projects/${p.id}`);
  return h('article', { class: 'b-proj-card glass-card' },
    h('div', { class: 'b-proj-art' }, projectArt(p), projectStatusPill(p.status)),
    h('div', { class: 'b-proj-body' },
      h('p', { class: 'b-sub' }, p.code),
      h('h2', { class: 'b-proj-name' }, h('a', { href, class: 'b-stretch' }, p.name)),
      toReview > 0 ? h('p', { class: 'b-proj-warn' }, icon('alert', 16), `${count(toReview)} ${toReview === 1 ? 'row' : 'rows'} to review`) : null,
      p.status === 'PENDING' ? h('p', { class: 'b-proj-warn' }, icon('clock', 16), 'Waiting for an administrator to approve it.') : null,
      h('dl', { class: 'b-proj-facts' },
        h('div', null, h('dt', null, `${LOG_LABELS[log]} file`), h('dd', null, file ? file.fileName : 'No file', file ? h('span', { class: 'b-sub' }, displayStatus(p, file) === 'IN_USE' ? 'In use' : 'Replaced') : null)),
        h('div', { class: 'al-end' }, h('dt', null, 'Submittals'), h('dd', { class: 'b-big' }, count(total))),
        h('div', null, h('dt', null, 'Last import'), h('dd', null, lastImport ? dateTime(lastImport) : 'Never')),
        h('div', { class: 'al-end' }, h('dt', null, 'Members'), h('dd', null, count(membersOf(p)))))));
}

function renderList(ctx: PageContext): void {
  let redraw = (): void => undefined;
  redraw = live(ctx, () => {
    const all = [...store.data.projects].sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
    const pending = all.filter((p) => p.status === 'PENDING').length;
    const archived = all.filter((p) => p.status === 'ARCHIVED').length;
    const lead = [`${all.length === 1 ? '1 project' : `${all.length} projects`}`, pending ? `${pending} pending` : null, archived ? `${archived} archived` : null, 'Times in UTC']
      .filter(Boolean).join(' · ');
    if (all.length === 0) return [pageHead({ title: 'Projects' }), emptyState({ title: 'No projects yet', text: 'A project is created when you upload its first Excel log.', icon: 'layers' })];
    const cards = h('div', { class: 'b-proj-grid' }, all.map((p) => projectCard(p, store.view.logType)));
    cards.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest('.b-proj-card');
      const a = card?.querySelector<HTMLAnchorElement>('a.b-stretch');
      if (a && !(e.target as HTMLElement).closest('a,button')) navigate(a.getAttribute('href')?.replace(/^#\//, '') ?? 'projects');
    });
    return [
      pageHead({ title: 'Projects', lead }),
      h('div', { class: 'toolbar' }, logSwitch(() => redraw())),
      cards,
    ];
  });
}

export const projectsPage: PageDef = {
  path: 'projects',
  title: 'Projects',
  render: (ctx) => {
    const id = ctx.route.params[0];
    if (id === undefined) renderList(ctx);
    else renderProjectSettings(ctx, id);
  },
};
