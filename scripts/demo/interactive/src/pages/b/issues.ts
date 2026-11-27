/**
 * Issues (Q10, D57): Area of concern and Impact log, managed in the app, company-wide. The status is a fixed list
 * (Open, Closed, Reopened) changed only by Close issue / Reopen issue; the rule is @innovo/domain's.
 */
import { canChangeIssueStatus, nextIssueStatus, type IssueStatusAction } from '@innovo/domain';
import { h, icon } from '../../core/dom';
import type { DemoIssue, IssueStatus } from '../../core/data';
import { date } from '../../core/format';
import type { PageContext, PageDef } from '../../core/router';
import { newId, store } from '../../core/store';
import { button, card, dataTable, openDrawer, pageHead, searchField, segmented, select, toast, type Column } from '../../ui';
import { live } from './common';

type Sheet = DemoIssue['type'];
type Field = 'title' | 'buildingCodes' | 'actionBy' | 'targetDate' | 'suggestion' | 'issuedAt' | 'letterReference' | 'eiNo' | 'risk' | 'affectedActivities' | 'originator';

const SHEETS: Readonly<Record<Sheet, { tab: string; plural: string; edit: string; create: string }>> = {
  CONCERN: { tab: 'Area of concern', plural: 'areas of concern', edit: 'Edit area of concern', create: 'New area of concern' },
  IMPACT: { tab: 'Impact log', plural: 'impact log', edit: 'Edit impact', create: 'New impact' },
};

const FIELDS: Readonly<Record<Sheet, readonly Field[]>> = {
  CONCERN: ['title', 'buildingCodes', 'actionBy', 'targetDate', 'suggestion'],
  IMPACT: ['title', 'buildingCodes', 'issuedAt', 'letterReference', 'eiNo', 'risk', 'affectedActivities', 'originator'],
};

const LABELS: Readonly<Record<Field, string>> = {
  title: 'Title', buildingCodes: 'Buildings', actionBy: 'Action by', targetDate: 'Target date', suggestion: 'Suggestion',
  issuedAt: 'Date issued', letterReference: 'Letter reference', eiNo: 'EI No.', risk: 'Risk',
  affectedActivities: 'Affected activities', originator: 'Originator',
};

const STATUS_WORD: Readonly<Record<IssueStatus, string>> = { OPEN: 'Open', CLOSED: 'Closed', REOPENED: 'Reopened' };

/** Open and Reopened share the attention gold and differ by word and icon; Closed takes the done green. */
export function issueStatusTag(status: IssueStatus): HTMLElement {
  const glyph = status === 'CLOSED' ? 'check-circle' : status === 'REOPENED' ? 'history' : 'alert';
  return h('span', { class: 'b-issue-status', dataset: { status } }, icon(glyph, 14), STATUS_WORD[status]);
}

const actionOf = (s: IssueStatus): IssueStatusAction => (canChangeIssueStatus(s, 'close') ? 'close' : 'reopen');

function valueOf(issue: DemoIssue, f: Field): string {
  return f === 'buildingCodes' ? issue.buildingCodes.join(', ') : (issue[f] ?? '');
}

function formFields(sheet: Sheet, issue: DemoIssue | null): { el: HTMLElement; read: () => Record<Field, string>; focus: () => void } {
  const controls = new Map<Field, HTMLInputElement | HTMLTextAreaElement>();
  const el = h('div', { class: 'b-form' }, FIELDS[sheet].map((f) => {
    const id = `iss-${f}-${Math.random().toString(36).slice(2, 7)}`;
    const date = f === 'targetDate' || f === 'issuedAt';
    const long = f === 'suggestion' || f === 'affectedActivities' || f === 'risk';
    const control = long
      ? h('textarea', { id, class: 'field input textarea', rows: '3' })
      : h('input', { id, class: 'field input', type: date ? 'date' : 'text', required: f === 'title' });
    control.value = issue ? valueOf(issue, f) : '';
    controls.set(f, control);
    return h('div', { class: 'field-wrap' },
      h('label', { for: id, class: 'field-label' }, LABELS[f], f === 'title' ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
      control,
      f === 'buildingCodes' ? h('p', { class: 'field-hint' }, 'Building codes separated by commas, e.g. B1, B2.') : null,
      f === 'title' ? h('p', { class: 'field-error', role: 'alert', hidden: true }, 'Enter a title.') : null);
  }));
  const read = () => Object.fromEntries(FIELDS[sheet].map((f) => [f, controls.get(f)?.value.trim() ?? ''])) as Record<Field, string>;
  return { el, read, focus: () => controls.get('title')?.focus() };
}

function apply(target: DemoIssue, sheet: Sheet, v: Record<Field, string>): void {
  for (const f of FIELDS[sheet]) {
    if (f === 'buildingCodes') target.buildingCodes = v[f].split(',').map((x) => x.trim()).filter(Boolean);
    else if (f === 'title') target.title = v[f];
    else target[f] = v[f] === '' ? null : v[f];
  }
}

function titleOk(form: HTMLElement, title: string): boolean {
  const err = form.querySelector<HTMLElement>('.field-error');
  if (err) err.hidden = title !== '';
  return title !== '';
}

function statusPanel(issue: DemoIssue): HTMLElement {
  const host = h('div', { class: 'b-status-panel', role: 'group', 'aria-label': 'Status' });
  const paint = () => {
    const action = actionOf(issue.status);
    const btn = button(action === 'close' ? 'Close issue' : 'Reopen issue', {
      icon: action === 'close' ? 'check' : 'history',
      size: 'sm',
      onClick: () => {
        const next = nextIssueStatus(issue.status, action);
        store.update((d) => { const t = d.issues.find((x) => x.id === issue.id); if (t) t.status = next; });
        issue.status = next;
        toast(action === 'close' ? 'Issue closed' : 'Issue reopened');
        paint();
        host.querySelector<HTMLElement>('button')?.focus();
      },
    });
    host.replaceChildren(h('span', { class: 'field-label' }, 'Status'), h('span', { 'aria-live': 'polite' }, issueStatusTag(issue.status)), btn);
  };
  paint();
  return host;
}

export function openIssue(issue: DemoIssue | null, sheet: Sheet): void {
  const form = formFields(sheet, issue);
  const formEl = h('form', { class: 'b-issue-form', novalidate: true },
    issue ? statusPanel(issue) : h('p', { class: 'b-note' }, icon('info', 16), 'A new issue starts as Open.'),
    form.el);
  const submit = () => {
    const v = form.read();
    if (!titleOk(formEl, v.title)) { form.focus(); return; }
    if (issue === null) {
      const created: DemoIssue = {
        id: newId('issue'), type: sheet, title: v.title, buildingCodes: [], status: 'OPEN', issuedAt: null, actionBy: null,
        targetDate: null, suggestion: null, letterReference: null, eiNo: null, risk: null, affectedActivities: null, originator: null,
      };
      apply(created, sheet, v);
      store.update((d) => { d.issues.unshift(created); });
      toast('Issue created');
    } else {
      const unchanged = FIELDS[sheet].every((f) => valueOf(issue, f) === v[f]);
      if (unchanged) { toast('Nothing to save: you have not changed anything.', 'info'); return; }
      store.update((d) => { const t = d.issues.find((x) => x.id === issue.id); if (t) apply(t, sheet, v); });
      toast('Issue saved');
    }
    drawer.close();
  };
  formEl.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  const drawer = openDrawer({
    title: issue ? SHEETS[sheet].edit : SHEETS[sheet].create,
    subtitle: issue ? issue.title : 'Company-wide: issues are not tied to one project.',
    body: formEl,
    footer: [button('Cancel', { onClick: () => drawer.close() }), button(issue ? 'Save changes' : 'Create issue', { variant: 'primary', onClick: submit })],
  });
  if (issue === null) form.focus();
}

function columns(sheet: Sheet): Column<DemoIssue>[] {
  const text = (f: Field, optional = false): Column<DemoIssue> => ({ key: f, label: LABELS[f], optional, render: (i) => valueOf(i, f) || '–' });
  const status: Column<DemoIssue> = { key: 'status', label: 'Status', render: (i) => issueStatusTag(i.status), sort: (i) => STATUS_WORD[i.status] };
  const title: Column<DemoIssue> = { key: 'title', label: 'Title', render: (i) => h('strong', { class: 'b-issue-title' }, i.title), sort: (i) => i.title.toLowerCase() };
  const when = (f: 'targetDate' | 'issuedAt'): Column<DemoIssue> => ({ key: f, label: LABELS[f], render: (i) => date(i[f]), sort: (i) => i[f] });
  return sheet === 'CONCERN'
    ? [title, text('buildingCodes', true), status, text('actionBy', true), when('targetDate'), text('suggestion', true)]
    : [title, text('buildingCodes', true), status, when('issuedAt'), text('letterReference', true), text('risk', true), text('originator', true)];
}

function render(ctx: PageContext): void {
  let sheet: Sheet = ctx.route.query.get('sheet') === 'IMPACT' ? 'IMPACT' : 'CONCERN';
  let statusFilter = ctx.route.query.get('status') ?? '';
  let search = '';
  const host = h('div');
  const paintTable = () => {
    const all = store.data.issues.filter((i) => i.type === sheet);
    const needle = search.trim().toLowerCase();
    const rows = all.filter((i) => (statusFilter === '' || i.status === statusFilter) && (needle === '' || i.title.toLowerCase().includes(needle)));
    const table = dataTable<DemoIssue>({
      columns: columns(sheet), rows, rowKey: (i) => i.id, caption: SHEETS[sheet].tab,
      empty: all.length === 0
        ? { title: 'No issues yet', text: 'Issues are added here in the app.' }
        : { title: 'No issues match these filters', text: 'Change the status or clear the search.' },
      onRowClick: (i) => openIssue(i, sheet),
    });
    host.replaceChildren(table.el);
  };
  let redraw = (): void => undefined;
  redraw = live(ctx, () => {
    const tabs = segmented<Sheet>({
      label: 'Issue sheets', value: sheet,
      options: [{ value: 'CONCERN', label: SHEETS.CONCERN.tab }, { value: 'IMPACT', label: SHEETS.IMPACT.tab }],
      onChange: (v) => { sheet = v; ctx.setQuery({ sheet: v === 'IMPACT' ? v : null }); redraw(); },
    });
    const filter = select({
      label: 'Status', value: statusFilter,
      options: [{ value: '', label: 'All statuses' }, { value: 'OPEN', label: 'Open' }, { value: 'REOPENED', label: 'Reopened' }, { value: 'CLOSED', label: 'Closed' }],
      onChange: (v) => { statusFilter = v; ctx.setQuery({ status: v }); paintTable(); },
    });
    const searchBox = searchField({ label: `Search ${SHEETS[sheet].plural}`, placeholder: 'Search by title', value: search, onInput: (v) => { search = v; paintTable(); } });
    const create = button('New issue', { variant: 'primary', icon: 'plus', onClick: () => openIssue(null, sheet) });
    paintTable();
    return [
      pageHead({ title: 'Issues', lead: 'Company-wide areas of concern and impacts, managed in the app.', actions: create }),
      h('div', { class: 'b-tabs-row' }, tabs),
      card({ flush: true, class: 'b-table-card', body: [h('div', { class: 'toolbar b-card-toolbar' }, h('div', { class: 'b-grow' }, searchBox), filter), host] }),
    ];
  });
}

export const issuesPage: PageDef = { path: 'issues', title: 'Issues', render };
