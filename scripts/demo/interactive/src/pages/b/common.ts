/**
 * Helpers shared by demo-13b's pages (Subcontractors, Issues, Lessons, Import, Files, Projects, Users, Sign in).
 * Formatting and arrangement only: every figure comes from core/kpi (which calls @innovo/domain).
 */
import type { KpiTiles, LogType, Rate } from '@innovo/domain';
import { h, icon, type Child } from '../../core/dom';
import { count, LOG_LABELS, pctNumber } from '../../core/format';
import type { PageContext } from '../../core/router';
import { store } from '../../core/store';
import type { DemoFile, DemoProject, DemoRun } from '../../core/data';
import { kpiBand, popover, segmented, sparkline, type KpiTileSpec } from '../../ui';

/** The rules in plain words (apps/web/src/shared/kpi/messages.ts). */
export const HELP = {
  approved: 'Approved = A + B, out of all latest revisions, including not submitted (NS) and E. Superseded (S) and terminated (X) revisions are not counted.',
  underReview: 'Under review = UR: submitted with no consultant code yet, out of all latest revisions.',
  reviseOrRejected: 'Revise / rejected = C + D, out of all latest revisions. This is the rejection rate, compared with the project target.',
  overdue: 'Overdue Days above zero, read from the Excel as it was last saved, out of the latest revisions submitted and not yet returned.',
  lateVsPlan: 'Not submitted (NS) latest revisions whose Planned Submission Date has passed today, out of all not-submitted rows.',
} as const;

/**
 * Re-renders the page on every data change (issues, files, projects...). `paint` builds the page content; the scroll
 * position is kept so a save does not jump the page. Returns the redraw function (for filter changes).
 */
export function live(ctx: PageContext, paint: () => Child): () => void {
  let painted = false;
  const draw = () => {
    const y = window.scrollY;
    const page = h('div', { class: ['page b-page', painted && 'b-repaint'] }, paint());
    ctx.root.replaceChildren(page);
    painted = true;
    window.scrollTo(0, y);
  };
  draw();
  ctx.watch((kind) => {
    if (kind === 'data') draw();
  });
  return draw;
}

/** The log switch (Shop Drawings | Materials | As Built), bound to the shared view state. */
export function logSwitch(onChange?: (log: LogType) => void, available: readonly LogType[] = ['SD', 'MS', 'AB']): HTMLElement {
  return segmented<LogType>({
    label: 'Log',
    options: (['SD', 'MS', 'AB'] as const).map((value) => ({ value, label: LOG_LABELS[value], disabled: !available.includes(value) })),
    value: store.view.logType,
    onChange: (value) => {
      store.setView({ logType: value });
      onChange?.(value);
    },
  });
}

/** "i128" code tag followed by the project name. */
export function projectLabel(p: Pick<DemoProject, 'code' | 'name'>): HTMLElement {
  return h('span', { class: 'b-project' }, h('span', { class: 'b-code' }, p.code), h('span', null, p.name));
}

const of = (n: number, base: number | null, none: string, unit = 'submittals'): string =>
  base === null ? `${count(n)} ${unit}` : base === 0 ? none : `${count(n)} of ${count(base)}`;

function helpOf(text: string): HTMLElement {
  return h('p', null, text);
}

export interface TileBases {
  readonly withConsultant: number | null;
  readonly notSubmitted: number | null;
}

/**
 * The five-figure KPI band (% first, count second) of a set of tiles. `bases` are the API's own denominators where
 * known (dashboard summary); without them only the count is shown under the percentage.
 */
export function tilesBand(t: KpiTiles, o: { readonly bases?: TileBases; readonly trend?: readonly Rate[]; readonly savedNote?: string | null } = {}): HTMLElement {
  const trend = o.trend ?? [];
  const noOverdue = t.overdue.rate === null;
  const noLate = t.lateVsPlan.rate === null;
  const tiles: KpiTileSpec[] = [
    {
      label: 'Approved', lead: true, percent: true, value: pctNumber(t.approved.rate), statuses: ['A', 'B'],
      detail: of(t.approved.count, t.total, 'No submittals'), help: helpOf(HELP.approved),
      extra: trend.some((v) => v !== null)
        ? h('div', { class: 'kpi-trend' }, sparkline(trend, 'Cumulative approval, last 12 months'), h('span', null, 'Cumulative approval, 12 months'))
        : null,
    },
    { label: 'Under review', percent: true, value: pctNumber(t.underReview.rate), statuses: ['UR'], detail: of(t.underReview.count, t.total, 'No submittals'), help: helpOf(HELP.underReview) },
    { label: 'Revise / rejected', percent: true, value: pctNumber(t.reviseOrRejected.rate), statuses: ['C', 'D'], detail: of(t.reviseOrRejected.count, t.total, 'No submittals'), help: helpOf(HELP.reviseOrRejected) },
    {
      label: 'Overdue', percent: true, value: pctNumber(t.overdue.rate),
      detail: noOverdue ? 'No open submittals' : of(t.overdue.count, o.bases?.withConsultant ?? null, 'No open submittals', 'overdue'),
      note: o.savedNote ?? null, help: helpOf(HELP.overdue),
    },
    {
      label: 'Late vs plan', percent: true, value: pctNumber(t.lateVsPlan.rate),
      detail: noLate ? 'Nothing left to submit' : of(t.lateVsPlan.count, o.bases?.notSubmitted ?? null, 'Nothing left to submit', 'late'),
      help: helpOf(HELP.lateVsPlan),
    },
  ];
  return kpiBand(tiles);
}

/** The newest "Excel last saved" time among the in-use files of a log (shown next to Overdue). */
export function savedNoteOf(projects: readonly DemoProject[], logType: LogType): string | null {
  const times = projects.flatMap((p) => p.files.filter((f) => f.logType === logType && f.status === 'ACTIVE').map((f) => f.lastModified));
  const newest = times.sort().at(-1);
  return newest ? `Excel ${newest.slice(8, 10).replace(/^0/, '')} ${MONTHS[Number(newest.slice(5, 7)) - 1]} ${newest.slice(11, 16)}` : null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** File status as the app words it (Files, Import, Projects). */
export const FILE_STATUS: Readonly<Record<string, { readonly label: string; readonly tone: 'ok' | 'info' | 'warn' | 'danger' | 'neutral'; readonly icon: 'check-circle' | 'info' | 'clock' | 'ban' | 'history' }>> = {
  IN_USE: { label: 'In use', tone: 'ok', icon: 'check-circle' },
  REPLACED: { label: 'Replaced', tone: 'info', icon: 'info' },
  WAITING: { label: 'Waiting for you', tone: 'warn', icon: 'clock' },
  REFUSED: { label: 'Refused', tone: 'danger', icon: 'ban' },
  UNDONE: { label: 'Undone', tone: 'neutral', icon: 'history' },
};

/** The newest run that read a file. */
export function runOf(p: DemoProject, fileId: string): DemoRun | undefined {
  return [...p.runs].filter((r) => r.fileId === fileId).sort((a, b) => a.startedAt.localeCompare(b.startedAt)).at(-1);
}

/** Stored file status -> what the Files area shows (apps/web/src/mocks/model/files.ts fileStatusOf). */
export function displayStatus(p: DemoProject, f: DemoFile): string {
  switch (f.status) {
    case 'ACTIVE': return 'IN_USE';
    case 'PENDING': return 'WAITING';
    case 'SUPERSEDED': return runOf(p, f.id)?.status === 'DISCARDED' ? 'UNDONE' : 'REPLACED';
    default: return 'REFUSED';
  }
}

/** A number from a run's counts (counts also hold a nested record, skippedByReason). */
export function countOf(run: DemoRun | undefined, key: string): number {
  const v = run?.counts[key];
  return typeof v === 'number' ? v : 0;
}

export function fileStatusPill(status: string): HTMLElement {
  const meta = FILE_STATUS[status] ?? { label: status, tone: 'neutral' as const, icon: 'info' as const };
  return h('span', { class: ['pill', `tone-${meta.tone}`, 'b-file-status'], dataset: { status } }, icon(meta.icon, 14), meta.label);
}

export const originLabel = (f: Pick<DemoFile, 'origin'>): string =>
  f.origin === 'SHAREPOINT' ? 'SharePoint' : 'Manual upload';

/** Small "i" button opening a short explanation (keyboard: Enter / Space; Escape closes). */
export function infoButton(label: string, text: Child): HTMLButtonElement {
  const btn = h('button', { type: 'button', class: 'kpi-help', 'aria-label': label, 'aria-expanded': 'false' }, icon('info', 16));
  btn.addEventListener('click', () => popover(btn, h('div', { class: 'help-pop' }, h('div', { class: 'help-text' }, text)), { label }));
  return btn;
}

/** Back link at the top of a detail page ("‹ Subcontractors"). */
export function backLink(href: string, text: string): HTMLElement {
  return h('a', { href, class: 'b-back' }, icon('chevron-left', 16), text);
}

/** Two initials of a name ("Elena Engineer" -> "EE"). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

/** A ruled strip of label / value cells (file detail, subcontractor header, manifest). */
export function strip(cells: readonly (readonly [string, Child])[], label: string): HTMLElement {
  return h('dl', { class: 'b-strip', 'aria-label': label },
    cells.map(([k, v]) => h('div', { class: 'b-strip-cell' }, h('dt', null, k), h('dd', null, v ?? '–'))));
}

let undoHost: HTMLElement | null = null;

/** Toast with an Undo button (Rows to review decisions); stays 6 s, Undo runs `onUndo` once. */
export function undoToast(message: string, onUndo: () => void): void {
  if (undoHost === null || !undoHost.isConnected) {
    undoHost = h('div', { class: 'toast-host b-undo-host', role: 'status', 'aria-live': 'polite' });
    document.body.append(undoHost);
  }
  let done = false;
  const el: HTMLElement = h('div', { class: 'toast tone-ok b-undo-toast' },
    icon('check-circle', 18),
    h('span', null, message),
    h('button', { type: 'button', class: 'b-undo-btn', on: { click: () => {
      if (done) return;
      done = true;
      onUndo();
      el.remove();
    } } }, 'Undo'));
  undoHost.replaceChildren(el);
  window.setTimeout(() => el.classList.add('leaving'), 5600);
  window.setTimeout(() => el.remove(), 6000);
}
