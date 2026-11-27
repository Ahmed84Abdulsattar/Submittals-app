/**
 * Rows to review (D33): rows held back because something is missing are not counted until an administrator accepts
 * them. Tabs To review / Accepted / Rejected, grouped by what is missing; accept or reject one row, the selected rows
 * or a whole group, with an Undo toast. Keys on a focused row: a accept, r reject, x select, j / k move.
 */
import { h, icon } from '../../core/dom';
import { count } from '../../core/format';
import { hrefOf } from '../../core/router';
import { button, emptyState } from '../../ui';
import { undoToast } from './common';
import { decide, restore, reviewLines, type Decision, type ReviewLine } from './files-data';

const TAB_LABEL: Readonly<Record<Decision, string>> = { PENDING: 'To review', ACCEPTED: 'Accepted', REJECTED: 'Rejected' };

const keyOf = (l: ReviewLine): string => `${l.project.id}|${l.row.id}`;
const missingText = (l: ReviewLine): string => (l.row.missing.length > 0 ? l.row.missing.join(' or ') : 'a required value');

function act(lines: readonly ReviewLine[], decision: Decision): void {
  if (lines.length === 0) return;
  const before = decide(lines, decision);
  const verb = decision === 'ACCEPTED' ? 'accepted' : decision === 'REJECTED' ? 'rejected' : 'back to review';
  undoToast(`${count(lines.length)} ${lines.length === 1 ? 'row' : 'rows'} ${verb}`, () => restore(before));
}

/** The Rows to review panel; `scope` narrows to one file or one project. Re-rendered by the page on data changes. */
export function reviewPanel(scope: { readonly fileId?: string; readonly projectId?: string }, state: { tab: Decision; selected: Set<string> }, repaint: () => void): HTMLElement {
  const all = reviewLines(scope);
  const counts: Record<Decision, number> = { PENDING: 0, ACCEPTED: 0, REJECTED: 0 };
  for (const l of all) counts[l.row.decision] += 1;
  const lines = all.filter((l) => l.row.decision === state.tab);
  const showProject = scope.fileId === undefined && scope.projectId === undefined;

  const tabStrip = h('div', { class: 'segmented b-review-tabs', role: 'tablist', 'aria-label': 'Decisions' },
    (['PENDING', 'ACCEPTED', 'REJECTED'] as const).map((t) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === state.tab), class: ['seg', t === state.tab && 'on'],
        on: { click: () => { state.tab = t; state.selected.clear(); repaint(); } } }, `${TAB_LABEL[t]} (${count(counts[t])})`)));
  const hint = h('p', { class: 'b-keys', 'aria-hidden': 'true' }, 'j / k move · a accept · r reject · x select');

  if (lines.length === 0) {
    const empty = state.tab === 'PENDING'
      ? emptyState({ title: 'Nothing to review', text: 'Every held row has a decision. Rows without a Submittal Ref. No. are always skipped.', icon: 'check-circle' })
      : emptyState({ title: `No ${TAB_LABEL[state.tab].toLowerCase()} rows`, text: 'Decisions you make appear here.' });
    return h('div', { class: 'b-review' }, h('div', { class: 'b-review-top' }, tabStrip, hint), empty);
  }

  const selectedLines = lines.filter((l) => state.selected.has(keyOf(l)));
  const pendingTab = state.tab === 'PENDING';
  const bulk = selectedLines.length > 0
    ? h('div', { class: 'b-bulk', role: 'region', 'aria-label': 'Selected rows' },
        h('span', null, `${count(selectedLines.length)} selected`),
        pendingTab || state.tab === 'REJECTED' ? button('Accept', { size: 'sm', icon: 'check', onClick: () => { state.selected.clear(); act(selectedLines, 'ACCEPTED'); } }) : null,
        pendingTab || state.tab === 'ACCEPTED' ? button('Reject', { size: 'sm', icon: 'x', onClick: () => { state.selected.clear(); act(selectedLines, 'REJECTED'); } }) : null,
        button('Clear selection', { size: 'sm', variant: 'ghost', onClick: () => { state.selected.clear(); repaint(); } }))
    : null;

  const groups = new Map<string, ReviewLine[]>();
  for (const l of lines) groups.set(missingText(l), [...(groups.get(missingText(l)) ?? []), l]);

  const rowEl = (l: ReviewLine): HTMLElement => {
    const k = keyOf(l);
    const cb = h('input', { type: 'checkbox', 'aria-label': `Select ${l.row.ref || 'row'} (${l.row.sheet}!${l.row.rowNumber})`, checked: state.selected.has(k),
      on: { change: () => { if (cb.checked) state.selected.add(k); else state.selected.delete(k); repaint(); } } });
    const decideBtns = state.tab === 'PENDING'
      ? [button(null, { icon: 'check', label: `Accept ${l.row.ref}`, size: 'sm', variant: 'ghost', onClick: () => act([l], 'ACCEPTED') }),
         button(null, { icon: 'x', label: `Reject ${l.row.ref}`, size: 'sm', variant: 'ghost', onClick: () => act([l], 'REJECTED') })]
      : [button('Undo decision', { icon: 'history', size: 'sm', variant: 'ghost', onClick: () => act([l], 'PENDING') })];
    const tr = h('tr', { tabindex: '0', dataset: { key: k } },
      h('td', { class: 'b-cb' }, cb),
      showProject ? h('td', null, h('a', { href: hrefOf(`projects/${l.project.id}`) }, l.project.code)) : null,
      h('td', null, h('span', { class: 'b-sheetrow' }, `${l.row.sheet}!${l.row.rowNumber}`)),
      h('td', null, h('strong', null, l.row.ref || 'No Ref')),
      h('td', { class: 'al-end' }, l.row.rev === null ? '–' : String(l.row.rev)),
      h('td', { class: 'opt' }, h('span', { class: 'b-missing' }, missingText(l))),
      h('td', { class: 'al-end b-decide' }, decideBtns));
    tr.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement) !== tr) return;
      const move = (dir: 1 | -1) => {
        const rows = [...tr.closest('table')?.querySelectorAll<HTMLElement>('tbody tr[data-key]') ?? []];
        rows[rows.indexOf(tr) + dir]?.focus();
      };
      if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'x') { cb.click(); }
      else if (e.key === 'a' && state.tab !== 'ACCEPTED') act([l], 'ACCEPTED');
      else if (e.key === 'r' && state.tab !== 'REJECTED') act([l], 'REJECTED');
    });
    return tr;
  };

  const cols = 5 + (showProject ? 1 : 0) + 1;
  const body = [...groups].flatMap(([missing, group]) => [
    h('tr', { class: 'b-group-row' }, h('th', { colspan: String(cols), scope: 'rowgroup' },
      h('div', { class: 'b-group-head' },
        h('span', null, `Missing ${missing} · ${count(group.length)} ${group.length === 1 ? 'row' : 'rows'}`),
        pendingTab ? h('span', { class: 'b-group-actions' },
          button('Accept group', { size: 'sm', onClick: () => act(group, 'ACCEPTED') }),
          button('Reject group', { size: 'sm', onClick: () => act(group, 'REJECTED') })) : null))),
    ...group.map(rowEl),
  ]);
  const allBox = h('input', { type: 'checkbox', 'aria-label': 'Select all rows on this tab', checked: selectedLines.length === lines.length,
    on: { change: () => { for (const l of lines) { if (allBox.checked) state.selected.add(keyOf(l)); else state.selected.delete(keyOf(l)); } repaint(); } } });
  const table = h('table', { class: 'table b-review-table' },
    h('caption', { class: 'sr-only' }, 'Rows to review'),
    h('thead', { class: 'ui-thead' }, h('tr', null,
      h('th', { scope: 'col', class: 'b-cb' }, allBox),
      showProject ? h('th', { scope: 'col' }, 'Project') : null,
      h('th', { scope: 'col' }, 'Sheet!row'),
      h('th', { scope: 'col' }, 'Submittal Ref. No.'),
      h('th', { scope: 'col', class: 'al-end' }, 'Rev'),
      h('th', { scope: 'col', class: 'opt' }, 'What is missing'),
      h('th', { scope: 'col', class: 'al-end' }, 'Decide'))),
    h('tbody', null, body));
  return h('div', { class: 'b-review' },
    h('div', { class: 'b-review-top' }, tabStrip, hint),
    bulk,
    h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Rows to review' }, table),
    h('p', { class: 'b-note' }, icon('info', 16), 'An accepted row is counted on the dashboards and the register at once. Rows without a Submittal Ref. No. are always skipped.'));
}
