/** Submittal drawer: Details and Revisions tabs; ↑ / ↓ move through the register's current order. */
import type { Child } from '../../core/dom';
import { h } from '../../core/dom';
import { count, date, dateTime, LOG_LABELS } from '../../core/format';
import { revisionsOf, type RegisterRow } from '../../core/kpi';
import { facts, openDrawer, pill, revisionTag, statusChip, statusWithLabel, tabs } from '../../ui';

export const titleOf = (r: RegisterRow): string => {
  const d = r.row.data;
  return (d.logType === 'MS' ? (d.materialDescription ?? d.materialItem) : (d.title ?? d.drawingTitle ?? d.category)) ?? '–';
};

const WARNING_TEXT: Readonly<Record<string, string>> = {
  LOCATION_NOT_IN_LIST: 'Location is not in the project Lists',
  UNKNOWN_CATEGORY: 'Category is not in the project Lists',
  DUPLICATE_REF_REV: 'The same Ref. and Rev. appears twice in the file',
  UNKNOWN_STATUS: 'Status text was not a known consultant code',
  INVALID_REV: 'Rev. is not a whole number',
  OVERDUE_MISSING: 'Overdue Days is empty in the Excel',
  INVALID_DATE: 'A date cell could not be read',
  INVALID_NUMBER: 'A number cell could not be read',
  RETURNED_BEFORE_SUBMITTED: 'Date Returned is before Date Submitted',
  CORRECTION_CONFLICT: 'The Excel changed a field the Technical Manager corrected',
};

function details(r: RegisterRow): HTMLElement {
  const d = r.row.data;
  const ev = r.ev;
  const sd = d.logType !== 'MS';
  const items: [string, Child][] = [
    ['Status', statusWithLabel(ev.status)],
    ['Revision state', h('span', { class: 'status-label' }, revisionTag(ev.revisionState), { L: 'Latest', S: 'Superseded', X: 'Terminated' }[ev.revisionState])],
    ['Discipline', ev.classification.discipline],
    [sd ? 'Category' : 'Material item', sd ? ev.classification.category : (d.materialItem ?? '–')],
    ['Group', ev.classification.group],
    ['Subcontractor', d.subcontractor],
    ...(sd
      ? ([['Locations', [d.location1, d.location2, d.location3].filter(Boolean).join(' · ') || '–'], ['Drawing no.', d.drawingNo]] as [string, Child][])
      : ([['Manufacturer', d.manufacturer], ['Sample required', d.sampleRequired], ['Sustainability review', d.sustainabilityReview]] as [string, Child][])),
    ['Planned submission', date(d.plannedSubmissionDate)],
    ['Date submitted', date(d.dateSubmitted)],
    ['Date returned', date(d.dateReturned)],
    ['Review period', `${ev.reviewPeriod} days (${d.rev === 0 ? 'Rev 0' : 'resubmission'})`],
    ['Due date', date(ev.dueDate)],
    ['Days under review', ev.daysUnderReview === null ? '–' : count(ev.daysUnderReview)],
    ['Overdue days', h('span', null, count(ev.overdueDays), h('span', { class: 'muted small' }, d.overdueSource === 'EXCEL' ? ' · read from the Excel' : ' · calculated (legacy)'))],
    ['Submission delay', ev.submissionDelay === null ? '–' : `${ev.submissionDelay} days`],
    ['Workflow ref.', d.workflowRef],
    ['Remarks', d.remarks],
    ...Object.entries(d.customFields).map(([k, v]) => [`${k} (custom)`, String(v)] as [string, Child]),
  ];
  const warnings = [...new Set([...r.row.warnings, ...ev.warnings.map((w) => w.code)])];
  return h('div', { class: 'drawer-details' },
    r.row.corrected
      ? h('div', { class: 'callout tone-warn' }, h('strong', null, 'Corrected in app'),
          r.row.corrections.map((c) => h('p', null, `${c.field}: Excel "${String(c.excelValue ?? '–')}" → "${String(c.correctedValue ?? '–')}". Reason: ${c.reason}${c.status === 'CONFLICT' ? ' · The Excel changed this field since: waiting for the Technical Manager.' : ''}`)))
      : null,
    facts(items),
    warnings.length
      ? h('div', { class: 'callout tone-info' }, h('strong', null, 'Import warnings'), h('ul', null, warnings.map((w) => h('li', null, WARNING_TEXT[w] ?? w))))
      : null,
    h('p', { class: 'muted small' }, `Source: ${r.project.files.find((f) => f.logType === d.logType)?.fileName ?? 'Excel'}, row ${d.sourceRow ?? '–'} · Excel is the master record.`));
}

function revisions(r: RegisterRow, open: (row: RegisterRow) => void): HTMLElement {
  const list = revisionsOf(r.project, r.row.data.logType, r.row.data.submittalRef);
  return h('ol', { class: 'rev-list' }, list.map((x) =>
    h('li', { class: ['rev-item', x.row.id === r.row.id && 'current'] },
      h('button', { type: 'button', class: 'rev-btn', 'aria-current': x.row.id === r.row.id ? 'true' : null, on: { click: () => open(x) } },
        h('span', { class: 'rev-no' }, `Rev ${x.row.data.rev}`), revisionTag(x.ev.revisionState), statusChip(x.ev.status, 'sm'),
        h('span', { class: 'rev-dates' }, `Submitted ${date(x.row.data.dateSubmitted)} · Returned ${date(x.row.data.dateReturned)}`)))));
}

/** Opens the drawer on `list[index]`; ↑ / ↓ walk the list. */
export function openSubmittal(list: readonly RegisterRow[], index: number, onShow: (r: RegisterRow) => void, initialTab = 0, onClose?: () => void): void {
  const r = list[index];
  if (r === undefined) return;
  onShow(r);
  const d = r.row.data;
  const go = (i: number, tab = 0) => openSubmittal(list, i, onShow, tab, onClose);
  const openRow = (x: RegisterRow) => {
    const i = list.findIndex((y) => y.row.id === x.row.id);
    if (i >= 0) go(i, 1);
    else openSubmittal([x], 0, onShow, 1, onClose);
  };
  openDrawer({
    title: `${d.submittalRef} · Rev ${d.rev}`,
    subtitle: [`${r.project.name} · ${LOG_LABELS[d.logType]} · `, titleOf(r), r.row.corrected ? [' ', pill('Corrected in app', 'warn', 'pencil')] : null],
    width: 'lg',
    onClose,
    onPrev: index > 0 ? () => go(index - 1) : undefined,
    onNext: index < list.length - 1 ? () => go(index + 1) : undefined,
    body: tabs([
      { label: 'Details', render: () => details(r) },
      { label: `Revisions (${revisionsOf(r.project, d.logType, d.submittalRef).length})`, render: () => revisions(r, openRow) },
    ], initialTab),
    footer: h('p', { class: 'muted small' }, `${index + 1} of ${list.length} · ↑ ↓ previous / next · Esc closes · Excel synced ${dateTime(r.project.lastSyncedAt)}`),
  });
}
