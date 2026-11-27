/** Dashboard cards. Every number is a field of the KpiSummary / MonthlyProgress from @innovo/domain. */
import type { BreakdownBar, KpiSummary, MonthlyProgress, StatusByGroupRow } from '@innovo/domain';
import type { DemoProject } from '../../core/data';
import { h } from '../../core/dom';
import { count, date, dateTime, monthShort, pct, plural, STATUS_META } from '../../core/format';
import { navigate } from '../../core/router';
import {
  button, card, chartOrTable, dataTable, donut, facts, progressChart, stackedBars, targetBars,
  type Segment, type StackRow,
} from '../../ui';

const meter = (rate: number | null, cls: string) =>
  h('span', { class: 'meter', 'aria-hidden': 'true' }, h('span', { class: `meter-fill fill-${cls}`, style: `width:${(rate ?? 0) * 100}%` }));

const rateCell = (rate: number | null, n: number, base: number, cls: string) =>
  h('div', { class: 'rate-cell' }, h('span', { class: 'rate-pct' }, pct(rate)), h('span', { class: 'rate-of' }, base === 0 ? '–' : `${n} of ${base}`), meter(rate, cls));

export function projectsCard(list: readonly { project: DemoProject; summary: KpiSummary }[], logLabel: string, onOpen: (id: string) => void): HTMLElement {
  const withRows = list.filter((x) => x.summary.tiles.total > 0);
  const without = list.filter((x) => x.summary.tiles.total === 0);
  const table = dataTable({
    caption: 'Projects',
    rows: withRows,
    rowKey: (x) => x.project.id,
    pageSize: 10,
    onRowClick: (x) => onOpen(x.project.id),
    columns: [
      { key: 'p', label: 'Project', sort: (x) => x.project.name, render: (x) => h('div', { class: 'proj-cell' },
        h('button', { type: 'button', class: 'link-like strong', on: { click: () => onOpen(x.project.id) } }, x.project.name),
        h('span', { class: 'muted small' }, `${x.project.code} · Last sync ${dateTime(x.project.lastSyncedAt)}`)) },
      { key: 't', label: 'Total', align: 'end', sort: (x) => x.summary.tiles.total, render: (x) => count(x.summary.tiles.total) },
      { key: 'a', label: 'Approved', align: 'end', sort: (x) => x.summary.tiles.approved.rate, render: (x) => rateCell(x.summary.tiles.approved.rate, x.summary.tiles.approved.count, x.summary.tiles.total, 'a') },
      { key: 'u', label: 'Under review', align: 'end', optional: true, sort: (x) => x.summary.tiles.underReview.rate, render: (x) => rateCell(x.summary.tiles.underReview.rate, x.summary.tiles.underReview.count, x.summary.tiles.total, 'ur') },
      { key: 'c', label: 'Revise / rejected', align: 'end', optional: true, sort: (x) => x.summary.tiles.reviseOrRejected.rate, render: (x) => rateCell(x.summary.tiles.reviseOrRejected.rate, x.summary.tiles.reviseOrRejected.count, x.summary.tiles.total, 'c') },
      { key: 'o', label: 'Overdue', align: 'end', sort: (x) => x.summary.tiles.overdue.rate, render: (x) => rateCell(x.summary.tiles.overdue.rate, x.summary.tiles.overdue.count, x.summary.bases.withConsultant, 'ns') },
    ],
    empty: { title: `No project has ${logLabel} yet` },
  });
  return card({
    title: 'Projects', subtitle: 'Each project on its own: latest revisions of this log.', class: 'span-wide',
    body: [table.el, without.length ? h('p', { class: 'card-note' }, `No submittals in this log: `, without.map((x, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'link-like', on: { click: () => onOpen(x.project.id) } }, x.project.name)])) : null],
  });
}

export function statusSplitCard(k: KpiSummary): HTMLElement {
  const segs: Segment[] = k.statusDistribution.map((x) => ({ key: x.status, label: STATUS_META[x.status].label, count: x.count, rate: x.rate, cls: STATUS_META[x.status].cls }));
  const view = chartOrTable(
    () => donut(segs, { value: count(k.tiles.total), label: 'Submittals' }),
    () => dataTable({ caption: 'Status split', rows: segs, rowKey: (x) => x.key, dense: true, columns: [
      { key: 's', label: 'Status', render: (x) => `${x.key} ${x.label}` },
      { key: 'n', label: 'Count', align: 'end', render: (x) => count(x.count) },
      { key: 'r', label: 'Share', align: 'end', render: (x) => pct(x.rate) }] }).el,
    'Status split');
  return card({ title: 'Status split', subtitle: 'Latest revisions, excludes S and X.', actions: view.actions, body: view.body });
}

export function rejectionCard(k: KpiSummary, rows: readonly { label: string; rate: number | null; target: number | null }[]): HTMLElement {
  const target = k.rejection.target;
  const met = k.rejection.met;
  return card({
    title: 'Rejection vs target',
    subtitle: `C + D over all latest revisions${target !== null ? `, against the ${pct(target, 0)} target` : ''}. All: ${pct(k.rejection.rate)}.`,
    actions: met === null ? null : h('span', { class: ['pill', met ? 'tone-ok' : 'tone-danger'] }, met ? 'Below target' : 'Above target'),
    body: targetBars(rows, target),
  });
}

const barSegments = (b: BreakdownBar): Segment[] => [
  { key: 'A·B', label: 'Approved (A + B)', count: b.approved.count, rate: b.approved.rate, cls: 'ab' },
  { key: 'C·D', label: 'Revise / rejected (C + D)', count: b.reviseOrRejected.count, rate: b.reviseOrRejected.rate, cls: 'cd' },
  { key: 'UR', label: 'Under review', count: b.underReview.count, rate: b.underReview.rate, cls: 'ur' },
  { key: 'NS', label: 'Not submitted', count: b.notSubmitted.count, rate: b.notSubmitted.rate, cls: 'ns' },
  { key: 'E·TR', label: 'Other (E, TR)', count: b.other.count, rate: b.other.rate, cls: 'etr' },
];

const LEGEND = h('span', { class: 'mini-legend', 'aria-hidden': 'true' }, ['ab', 'cd', 'ur', 'ns', 'etr'].map((c, i) =>
  h('span', null, h('i', { class: `fill-${c}` }), ['A·B', 'C·D', 'UR', 'NS', 'E·TR'][i])));

export function breakdownCard(title: string, subtitle: string, bars: readonly BreakdownBar[], o: { readonly limit?: number; readonly onBar?: (b: BreakdownBar) => void } = {}): HTMLElement {
  let expanded = false;
  const chart = () => {
    const shown = expanded || o.limit === undefined ? bars : bars.slice(0, o.limit);
    const rows: StackRow[] = shown.map((b) => ({ label: b.label, total: b.total, segments: barSegments(b), onClick: o.onBar ? () => o.onBar?.(b) : undefined }));
    const more = o.limit !== undefined && bars.length > o.limit
      ? button(expanded ? 'Show fewer' : `Show all (${bars.length})`, { variant: 'ghost', size: 'sm', icon: expanded ? 'chevron-up' : 'chevron-down', onClick: () => { expanded = !expanded; view.body.replaceChildren(chart()); } })
      : null;
    return h('div', null, stackedBars(rows, { label: title }), more ? h('div', { class: 'more-row' }, more) : null);
  };
  const table = () => dataTable({ caption: title, rows: bars, rowKey: (b) => b.key, dense: true, pageSize: 50, columns: [
    { key: 'l', label: 'Name', sort: (b) => b.label, render: (b) => b.label },
    { key: 't', label: 'Total', align: 'end', sort: (b) => b.total, render: (b) => count(b.total) },
    { key: 'a', label: 'A·B', align: 'end', sort: (b) => b.approved.count, render: (b) => `${pct(b.approved.rate)} (${b.approved.count})` },
    { key: 'c', label: 'C·D', align: 'end', sort: (b) => b.reviseOrRejected.count, render: (b) => `${pct(b.reviseOrRejected.rate)} (${b.reviseOrRejected.count})` },
    { key: 'u', label: 'UR', align: 'end', optional: true, render: (b) => `${pct(b.underReview.rate)} (${b.underReview.count})` },
    { key: 'n', label: 'NS', align: 'end', optional: true, render: (b) => `${pct(b.notSubmitted.rate)} (${b.notSubmitted.count})` }] }).el;
  const view = chartOrTable(chart, table, title);
  return card({ title, subtitle, actions: [LEGEND.cloneNode(true), view.actions], body: bars.length ? view.body : h('p', { class: 'card-note' }, 'Nothing to break down for this selection.') });
}

export function statusByGroupCard(rows: readonly StatusByGroupRow[]): HTMLElement {
  const stack: StackRow[] = rows.map((r) => ({
    label: r.group === '?' ? 'Unassigned' : r.group, total: r.total,
    segments: r.statuses.map((x) => ({ key: x.status, label: STATUS_META[x.status].label, count: x.count, rate: x.rate, cls: STATUS_META[x.status].cls })),
  }));
  return card({ title: 'Status by group', subtitle: "Out of each group's latest revisions.", class: 'span-wide', body: rows.length ? stackedBars(stack, { label: 'Status by group' }) : h('p', { class: 'card-note' }, 'No groups in this selection.') });
}

export function progressCard(p: MonthlyProgress, onMonth?: (month: string) => void): HTMLElement {
  const legend = h('span', { class: 'mini-legend' }, h('span', null, h('i', { class: 'fill-submitted' }), 'Submitted'), h('span', null, h('i', { class: 'fill-a' }), 'Approved'), h('span', null, h('i', { class: 'fill-line' }), 'Cumulative approval'));
  const view = chartOrTable(
    () => progressChart(p.months),
    () => dataTable({ caption: 'Monthly progress', rows: [...p.months].reverse(), rowKey: (m) => m.month, dense: true, pageSize: 12, onRowClick: onMonth ? (m) => onMonth(m.month) : undefined, columns: [
      { key: 'm', label: 'Month', render: (m) => monthShort(m.month) },
      { key: 's', label: 'Submitted', align: 'end', render: (m) => count(m.submitted) },
      { key: 'a', label: 'Approved', align: 'end', render: (m) => count(m.approved) },
      { key: 'cs', label: 'Cumulative submitted', align: 'end', optional: true, render: (m) => count(m.cumulativeSubmitted) },
      { key: 'ca', label: 'Cumulative approval', align: 'end', render: (m) => pct(m.cumulativeApprovalRate) }] }).el,
    'Monthly progress');
  return card({ title: 'Monthly progress', subtitle: 'Every revision, as the template counts it.', actions: [legend, view.actions], body: view.body, class: 'span-full' });
}

export function projectFactsCard(p: DemoProject, logType: string): HTMLElement {
  const files = p.files.filter((f) => f.status === 'ACTIVE');
  return card({
    title: 'Project', subtitle: `${p.code} · ${p.status === 'ACTIVE' ? 'Active' : 'Pending approval'}`,
    actions: button('Open register', { icon: 'register', size: 'sm', onClick: () => navigate('register', { project: p.id, log: logType }) }),
    body: [facts([
      ['Client', p.client], ['Consultant', p.consultant], ['Main contractor', p.mainContractor],
      ['Review days', `Rev 0: ${p.reviewDays.rev0} · Resubmission: ${p.reviewDays.resubmission}`],
      ['Rejection target', pct(p.rejectionTarget, 0)], ['Month-end reports', p.closedMonths.length ? p.closedMonths.map(monthShort).join(', ') : 'None closed yet'],
    ]), h('ul', { class: 'file-list' }, files.map((f) => h('li', null, h('span', { class: 'file-name' }, f.fileName), h('span', { class: 'muted small' }, `Saved ${date(f.lastModified)} · ${f.origin === 'SHAREPOINT' ? 'SharePoint' : 'Upload'}`))))],
  });
}

export const latestLine = (k: KpiSummary): string => plural(k.tiles.total, 'latest submittal');
