/**
 * Register: every row of the logs (counts and raw values as in Excel). Filters: project (All projects default), log,
 * revisions (latest only / all), status, overdue; search; sortable columns; pagination; row -> drawer.
 */
import type { LogType, Status } from '@innovo/domain';
import { h, keepFocus } from '../../core/dom';
import { count, date, LOG_LABELS, STATUS_META, STATUS_ORDER } from '../../core/format';
import { activeProjects, projectById, registerRows, type RegisterRow } from '../../core/kpi';
import type { PageContext, PageDef } from '../../core/router';
import { store } from '../../core/store';
import { button, card, dataTable, pageHead, pill, revisionTag, searchField, segmented, select, statusChip, toolbar, type Column } from '../../ui';
import { openSubmittal, titleOf } from './register-drawer';

interface RegState {
  project: string;
  log: LogType;
  state: 'L' | 'ALL';
  status: string;
  overdue: boolean;
  q: string;
  open: string | null;
}

function rowsFor(st: RegState): RegisterRow[] {
  const projects = st.project ? [projectById(st.project)].filter((p) => p !== undefined) : activeProjects();
  const statuses = st.status ? st.status.split(',') : null;
  const needle = st.q.trim().toLowerCase();
  return projects.flatMap(registerRows).filter((r) => {
    const d = r.row.data;
    if (d.logType !== st.log) return false;
    if (st.state === 'L' && r.ev.revisionState !== 'L') return false;
    if (statuses && (r.ev.status === null || !statuses.includes(r.ev.status))) return false;
    if (st.overdue && !r.ev.overdue) return false;
    if (!needle) return true;
    return [d.submittalRef, titleOf(r), d.subcontractor, r.ev.classification.category, r.ev.classification.discipline, d.drawingNo, r.project.code, r.project.name]
      .some((v) => v?.toLowerCase().includes(needle));
  });
}

function columns(st: RegState): Column<RegisterRow>[] {
  return [
    ...(st.project ? [] : [{ key: 'p', label: 'Project', sort: (r: RegisterRow) => r.project.code, render: (r: RegisterRow) => h('span', { class: 'code-tag', title: r.project.name }, r.project.code) }]),
    { key: 'ref', label: 'Submittal Ref. No.', sort: (r) => r.row.data.submittalRef, render: (r) => h('span', { class: 'ref' }, r.row.data.submittalRef, r.row.corrected ? h('span', { class: 'corr-dot', title: 'Corrected in app' }, '✎') : null) },
    { key: 'rev', label: 'Rev.', align: 'center', sort: (r) => r.row.data.rev, render: (r) => h('span', { class: 'rev-cell' }, String(r.row.data.rev), revisionTag(r.ev.revisionState)) },
    { key: 'title', label: st.log === 'MS' ? 'Material' : 'Title / category', sort: (r) => titleOf(r), render: (r) => h('span', { class: 'clip', title: titleOf(r) }, titleOf(r)) },
    { key: 'disc', label: 'Discipline', optional: true, sort: (r) => r.ev.classification.discipline, render: (r) => r.ev.classification.discipline },
    { key: 'sub', label: 'Subcontractor', optional: true, sort: (r) => r.row.data.subcontractor, render: (r) => h('span', { class: 'clip' }, r.row.data.subcontractor ?? '–') },
    { key: 'sent', label: 'Submitted', optional: true, sort: (r) => r.row.data.dateSubmitted, render: (r) => date(r.row.data.dateSubmitted) },
    { key: 'ret', label: 'Returned', optional: true, sort: (r) => r.row.data.dateReturned, render: (r) => date(r.row.data.dateReturned) },
    { key: 'st', label: 'Status', align: 'center', sort: (r) => (r.ev.status ? STATUS_ORDER.indexOf(r.ev.status) : 99), render: (r) => statusChip(r.ev.status) },
    { key: 'od', label: 'Overdue', align: 'end', sort: (r) => r.ev.overdueDays, render: (r) => h('span', { class: r.ev.overdueDays > 0 ? 'overdue' : 'zero' }, count(r.ev.overdueDays)) },
  ];
}

function filterBar(st: RegState, set: (p: Partial<RegState>) => void): HTMLElement {
  const statusOptions = [{ value: '', label: 'All statuses' }, ...STATUS_ORDER.map((s: Status) => ({ value: s, label: `${s} · ${STATUS_META[s].label}` }))];
  if (st.status && !statusOptions.some((o) => o.value === st.status)) statusOptions.push({ value: st.status, label: st.status.replace(/,/g, ' + ') });
  return toolbar(
    select({ label: 'Project', value: st.project, onChange: (v) => set({ project: v }), options: [{ value: '', label: 'All projects' }, ...activeProjects().map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))] }),
    h('div', { class: 'field-wrap' }, h('span', { class: 'field-label' }, 'Log'),
      segmented({ label: 'Log', value: st.log, onChange: (v) => set({ log: v }), options: (['SD', 'MS', 'AB'] as const).map((t) => ({ value: t, label: LOG_LABELS[t] })) })),
    select({ label: 'Revisions', value: st.state, onChange: (v) => set({ state: v }), options: [{ value: 'L', label: 'Latest only (L)' }, { value: 'ALL', label: 'All revisions (L S X)' }] }),
    select({ label: 'Status', value: st.status, onChange: (v) => set({ status: v }), options: statusOptions }),
    searchField({ label: 'Search the register', value: st.q, placeholder: 'Ref., title, subcontractor…', onInput: (v) => set({ q: v }) }),
  );
}

function render(ctx: PageContext, st: RegState, set: (p: Partial<RegState>) => void): void {
  const rows = rowsFor(st);
  const latest = rows.filter((r) => r.ev.revisionState === 'L').length;
  const chips = [
    st.overdue ? h('button', { type: 'button', class: 'pill tone-warn removable', on: { click: () => set({ overdue: false }) } }, 'Overdue only ✕') : null,
    st.status ? h('button', { type: 'button', class: 'pill tone-info removable', on: { click: () => set({ status: '' }) } }, `Status ${st.status.replace(/,/g, ' + ')} ✕`) : null,
  ];
  const show = (shown: RegisterRow) => { set({ open: shown.row.id }); table.setSelected(shown.row.id); };
  const closed = () => { set({ open: null }); table.setSelected(null); };
  const table = dataTable({
    caption: 'Submittal register', rows, rowKey: (r) => r.row.id, pageSize: 25, selectedKey: st.open,
    initialSort: { key: 'ref', dir: 'asc' },
    columns: columns(st),
    onRowClick: (_r, i, all) => openSubmittal(all, i, show, 0, closed),
    empty: { title: 'No submittals match', text: 'Clear the search or choose another log, status or project.' },
  });
  const reset = st.q || st.status || st.overdue || st.project || st.state !== 'L'
    ? button('Clear filters', { variant: 'ghost', icon: 'x', size: 'sm', onClick: () => set({ q: '', status: '', overdue: false, project: '', state: 'L' }) })
    : null;
  ctx.root.replaceChildren(h('div', { class: 'page register' },
    pageHead({ eyebrow: 'Logs', title: 'Register', lead: `Every submittal of the ${LOG_LABELS[st.log]} log${st.project ? ` of ${projectById(st.project)?.name ?? ''}` : ' on all projects'}, as in the Excel. Click a row for its details and revisions.` }),
    filterBar(st, (p) => set({ ...p, open: null })),
    card({ title: `${count(rows.length)} ${rows.length === 1 ? 'row' : 'rows'}`, subtitle: `${count(latest)} latest revisions${st.state === 'ALL' ? ` · ${count(rows.length - latest)} superseded or terminated` : ''}`,
      actions: [...chips, reset, pill('Read-only: Excel is the master', 'neutral', 'lock')], body: table.el, class: 'register-card' })));
  if (st.open) {
    const sorted = table.sorted();
    const i = sorted.findIndex((r) => r.row.id === st.open);
    // A deep link to a row the filters hide (e.g. a superseded revision) still opens it, on its own.
    const alone = i < 0 ? activeProjects().flatMap(registerRows).find((r) => r.row.id === st.open) : undefined;
    if (!document.querySelector('.drawer')) {
      if (i >= 0) openSubmittal(sorted, i, show, 0, closed);
      else if (alone) openSubmittal([alone], 0, show, 0, closed);
    }
  }
}

export const registerPage: PageDef = {
  path: 'register',
  title: 'Register',
  render(ctx) {
    const q = ctx.route.query;
    const log = q.get('log');
    const st: RegState = {
      project: q.get('project') ?? '',
      log: log === 'SD' || log === 'MS' || log === 'AB' ? log : store.view.logType,
      state: q.get('state') === 'ALL' ? 'ALL' : 'L',
      status: q.get('status') ?? '',
      overdue: q.get('overdue') === '1',
      q: q.get('q') ?? '',
      open: q.get('open'),
    };
    const sync = () => ctx.setQuery({ project: st.project || null, log: st.log, state: st.state === 'ALL' ? 'ALL' : null, status: st.status || null, overdue: st.overdue ? '1' : null, q: st.q || null, open: st.open });
    const set = (p: Partial<RegState>) => {
      const onlyOpen = Object.keys(p).length === 1 && 'open' in p;
      Object.assign(st, p);
      sync();
      if (!onlyOpen) keepFocus(ctx.root, () => render(ctx, st, set));
    };
    ctx.watch((kind) => { if (kind === 'data') render(ctx, st, set); });
    render(ctx, st, set);
  },
};
