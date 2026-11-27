/**
 * One file (D32): the ruled strip of facts, the lifecycle track (Uploaded -> Read -> In use -> Replaced / Undone),
 * what this file did, its import history and its rows to review.
 */
import { h } from '../../core/dom';
import type { DemoRun } from '../../core/data';
import { count, dateTime, LOG_LABELS } from '../../core/format';
import { hrefOf, type PageContext } from '../../core/router';
import { card, emptyState } from '../../ui';
import { backLink, countOf, fileStatusPill, live, originLabel, strip } from './common';
import { findFile, type Decision, type FileLine } from './files-data';
import { reviewPanel } from './review-rows';

type NodeState = 'past' | 'current' | 'future';
interface TrackNode { readonly label: string; readonly at: string | null; readonly state: NodeState }

function runsOf(f: FileLine): DemoRun[] {
  return f.project.runs.filter((r) => r.fileId === f.file.id).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** The track's steps for the file's status (apps/web/src/features/files/lib/lifecycle.ts). */
function lifecycle(f: FileLine): TrackNode[] {
  const runs = runsOf(f);
  const read = runs[0]?.startedAt ?? null;
  const used = runs.find((r) => r.status.startsWith('SUCCEEDED'))?.finishedAt ?? read;
  const steps: [string, string | null][] = [['Uploaded', f.file.uploadedAt ?? read], ['Read', read]];
  let current = 2;
  switch (f.status) {
    case 'REFUSED': steps.splice(1, 1, ['Refused', runs.at(-1)?.finishedAt ?? null]); current = 1; break;
    case 'WAITING': steps.push(['Waiting for you', runs.at(-1)?.startedAt ?? null]); break;
    case 'IN_USE': steps.push(['In use', used], ['Replaced / Undone', null]); break;
    case 'REPLACED': steps.push(['In use', used], ['Replaced', null]); current = 3; break;
    default: steps.push(['In use', used], ['Undone', runs.at(-1)?.finishedAt ?? null]); current = 3;
  }
  return steps.map(([label, at], i) => ({ label, at, state: i < current ? 'past' : i === current ? 'current' : 'future' }));
}

function track(nodes: readonly TrackNode[]): HTMLElement {
  return h('div', { class: 'b-track-wrap' },
    h('ol', { class: 'b-track', 'aria-label': 'Life of this file' }, nodes.map((n) =>
      h('li', { class: ['b-track-node', `is-${n.state}`], 'aria-current': n.state === 'current' ? 'step' : null },
        h('span', { class: 'b-track-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'b-track-label' }, n.label),
        n.at ? h('span', { class: 'b-track-at' }, dateTime(n.at)) : null))),
    h('p', { class: 'b-sub' }, 'Times in UTC'));
}

const TRIGGER: Readonly<Record<string, string>> = { SCHEDULE: 'Scheduled check', MANUAL: 'Sync now', UPLOAD: 'Manual upload' };
const OUTCOME: Readonly<Record<string, string>> = {
  SUCCEEDED: 'Imported', SUCCEEDED_WITH_WARNINGS: 'Imported with warnings', NEEDS_CONFIRMATION: 'Waiting for a decision',
  REJECTED: 'Refused', FAILED: 'Failed', DISCARDED: 'Undone', RUNNING: 'Reading', DRY_RUN: 'Checked only',
};

function didCard(f: FileLine): HTMLElement {
  const fig = (n: number, label: string) => h('div', { class: 'b-did' }, h('span', { class: 'b-did-n' }, count(n)), h('span', { class: 'b-did-l' }, label));
  const history = runsOf(f).reverse();
  return card({
    title: 'What this file did',
    body: [
      h('div', { class: 'b-did-row' },
        fig(f.added, 'Submittals added'), fig(f.changed, 'Submittals changed'), fig(f.removed, 'Submittals removed'), fig(f.skipped, 'Rows skipped (no Submittal Ref. No.)')),
      h('h3', { class: 'b-overline' }, 'Import history'),
      history.length === 0
        ? h('p', { class: 'b-sub' }, 'No reads recorded for this file.')
        : h('ol', { class: 'b-history' }, history.map((r) =>
            h('li', null,
              h('p', null, h('strong', null, dateTime(r.startedAt)), ` · ${TRIGGER[r.trigger] ?? r.trigger}`),
              h('p', null, h('strong', null, OUTCOME[r.status] ?? r.status), ` · ${count(countOf(r, 'new'))} added, ${count(countOf(r, 'changed'))} changed, ${count(countOf(r, 'removed'))} removed`)))),
    ],
  });
}

export function renderFileDetail(ctx: PageContext, fileId: string): void {
  const state = { tab: 'PENDING' as Decision, selected: new Set<string>() };
  let redraw = (): void => undefined;
  redraw = live(ctx, () => {
    const back = backLink(hrefOf('files'), 'All files');
    const f = findFile(decodeURIComponent(fileId));
    if (f === null) return [back, emptyState({ title: 'File not found', text: 'It may have been removed. Go back to all files.', icon: 'file' })];
    const reviewMatters = f.status === 'IN_USE' || f.status === 'WAITING';
    return [
      back,
      h('header', { class: 'b-detail-head' },
        h('p', { class: 'eyebrow' }, 'File'),
        h('h1', { class: 'page-title b-break' }, f.file.fileName),
        strip([
          ['Status', fileStatusPill(f.status)],
          ['Project', h('a', { href: hrefOf(`projects/${f.project.id}`) }, `${f.project.code} ${f.project.name}`)],
          ['Log', LOG_LABELS[f.file.logType]],
          ['Format', f.file.templateVersion === null ? 'Old format' : 'Current template'],
          ['Uploaded by', originLabel(f.file) === 'SharePoint' ? 'SharePoint' : 'Amira Admin'],
          ['Uploaded at', dateTime(f.at)],
          ['Excel last saved', dateTime(f.file.lastModified)],
        ], 'About this file'),
        track(lifecycle(f))),
      didCard(f),
      reviewMatters
        ? card({ title: 'Rows to review', subtitle: 'Rows to review are not counted until you accept them. Rows without a Submittal Ref. No. are always skipped.', flush: false, body: reviewPanel({ fileId: f.file.id }, state, () => redraw()) })
        : null,
    ];
  });
}
