/**
 * Progress: 12 months ending in the chosen month (every revision, docs/05 §5). The month selector moves the axis;
 * the table lists each month with its state (closed month-end report, live current month, not closed).
 */
import { monthsEnding, type LogType, type MonthlyProgressPoint } from '@innovo/domain';
import { h, keepFocus } from '../../core/dom';
import { count, LOG_LABELS, monthLong, monthShort, pct } from '../../core/format';
import { activeProjects, monthlyProgress, projectById, scope, TODAY } from '../../core/kpi';
import type { PageContext, PageDef } from '../../core/router';
import { store } from '../../core/store';
import { card, dataTable, emptyState, hero, kpiBand, pill, progressChart, segmented, select, toolbar } from '../../ui';

interface ProgState {
  project: string;
  log: LogType;
  month: string;
}

const REPORT_MONTH = TODAY.slice(0, 7);

function stateOf(month: string, projectId: string): { label: string; tone: 'ok' | 'info' | 'neutral' } {
  if (month === REPORT_MONTH) return { label: 'Live', tone: 'info' };
  const projects = scope(projectId || null);
  const closed = projects.filter((p) => p.closedMonths.includes(month)).length;
  if (closed === 0 || projects.length === 0) return { label: 'Not closed', tone: 'neutral' };
  return closed === projects.length ? { label: 'Closed · frozen', tone: 'ok' } : { label: `Closed for ${closed} of ${projects.length}`, tone: 'ok' };
}

function render(ctx: PageContext, st: ProgState, set: (p: Partial<ProgState>) => void): void {
  const progress = monthlyProgress({ projectId: st.project || null, logType: st.log, month: st.month });
  const point = progress.months.find((m) => m.month === st.month);
  const months = monthsEnding(REPORT_MONTH, 18).reverse();
  const project = st.project ? projectById(st.project) : undefined;
  const total = progress.months.reduce((n, m) => n + m.submitted, 0);
  const table = dataTable<MonthlyProgressPoint>({
    caption: 'Monthly progress table', rows: [...progress.months].reverse(), rowKey: (m) => m.month, pageSize: 12, selectedKey: st.month,
    onRowClick: (m) => set({ month: m.month }),
    columns: [
      { key: 'm', label: 'Month', render: (m) => h('strong', null, monthShort(m.month)) },
      { key: 's', label: 'Submitted', align: 'end', render: (m) => count(m.submitted) },
      { key: 'a', label: 'Approved', align: 'end', render: (m) => count(m.approved) },
      { key: 'cs', label: 'Cumulative submitted', align: 'end', optional: true, render: (m) => count(m.cumulativeSubmitted) },
      { key: 'ca', label: 'Cumulative approved', align: 'end', optional: true, render: (m) => count(m.cumulativeApproved) },
      { key: 'r', label: 'Cumulative approval %', align: 'end', render: (m) => pct(m.cumulativeApprovalRate) },
      { key: 'x', label: 'Month-end report', render: (m) => { const s = stateOf(m.month, st.project); return pill(s.label, s.tone, s.tone === 'ok' ? 'lock' : undefined); } },
    ],
  });
  ctx.root.replaceChildren(h('div', { class: 'page progress' },
    hero({ tags: [project ? project.code.toUpperCase() : 'ALL PROJECTS', monthLong(st.month).toUpperCase()], title: 'Progress',
      meta: [h('strong', null, LOG_LABELS[st.log]), ` · 12 months ending ${monthLong(st.month)} · every revision counts, as in the template`] }),
    toolbar(
      select({ label: 'Project', value: st.project, onChange: (v) => set({ project: v }), options: [{ value: '', label: 'All projects' }, ...activeProjects().map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))] }),
      h('div', { class: 'field-wrap' }, h('span', { class: 'field-label' }, 'Log'),
        segmented({ label: 'Log', value: st.log, onChange: (v) => set({ log: v }), options: (['SD', 'MS', 'AB'] as const).map((t) => ({ value: t, label: LOG_LABELS[t] })) })),
      select({ label: 'Axis ends in', value: st.month, onChange: (v) => set({ month: v }),
        options: months.map((m) => ({ value: m, label: `${monthLong(m)}${m === REPORT_MONTH ? ' (live)' : stateOf(m, st.project).label.startsWith('Closed') ? ' (closed)' : ''}` })) }),
    ),
    point ? kpiBand([
      { label: `Submitted in ${monthShort(st.month)}`, value: count(point.submitted), detail: 'Rows with Date Submitted in the month', lead: true },
      { label: `Approved in ${monthShort(st.month)}`, value: count(point.approved), statuses: ['A', 'B'], detail: 'A or B returned in the month' },
      { label: 'Cumulative approval', value: point.cumulativeApprovalRate === null ? '–' : (point.cumulativeApprovalRate * 100).toFixed(1), percent: true, detail: `${count(point.cumulativeApproved)} of ${count(point.cumulativeSubmitted)} over 12 months` },
      { label: 'Month-end report', value: stateOf(st.month, st.project).label, word: true, detail: st.month === REPORT_MONTH ? 'The current month is live' : 'Closed months are frozen snapshots' },
    ]) : null,
    total === 0
      ? emptyState({ title: 'Nothing submitted in these 12 months', text: 'Pick another log, project or month.', icon: 'progress' })
      : [card({ title: 'Monthly progress chart', subtitle: 'Bars: submitted and approved. Line: cumulative approval rate. Hover a mark for its value.', body: progressChart(progress.months) }),
         card({ title: 'Monthly table', subtitle: 'Click a month to move the axis to it.', body: table.el })]));
}

export const progressPage: PageDef = {
  path: 'progress',
  title: 'Progress',
  render(ctx) {
    const q = ctx.route.query;
    const log = q.get('log');
    const month = q.get('month');
    const st: ProgState = {
      project: q.get('project') ?? store.view.projectId ?? '',
      log: log === 'SD' || log === 'MS' || log === 'AB' ? log : store.view.logType,
      month: month && /^\d{4}-\d{2}$/.test(month) && month <= REPORT_MONTH ? month : REPORT_MONTH,
    };
    const set = (p: Partial<ProgState>) => {
      Object.assign(st, p);
      ctx.setQuery({ project: st.project || null, log: st.log, month: st.month === REPORT_MONTH ? null : st.month });
      keepFocus(ctx.root, () => render(ctx, st, set));
    };
    ctx.watch((kind) => { if (kind === 'data') render(ctx, st, set); });
    render(ctx, st, set);
  },
};
