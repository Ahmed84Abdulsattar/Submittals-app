/**
 * Import hub: Needs your attention (rows to review, projects waiting for an administrator) and Recent files, with the
 * Upload Excel panel. SharePoint sync is off in the sample: manual upload is the fallback (ADR-0008).
 */
import { h, icon } from '../../core/dom';
import { count, dateTime, LOG_LABELS } from '../../core/format';
import { hrefOf, type PageDef } from '../../core/router';
import { store } from '../../core/store';
import { button, card, grid, pageHead } from '../../ui';
import { fileStatusPill, live, originLabel } from './common';
import { allFiles, pendingCount } from './files-data';
import { openUpload } from './import-flow';

function attentionCard(): HTMLElement {
  const pending = pendingCount();
  const waiting = store.data.projects.filter((p) => p.status === 'PENDING');
  const items: HTMLElement[] = [];
  if (pending > 0) {
    items.push(h('div', { class: 'b-attn-item' },
      h('p', { class: 'b-attn-title' }, `${count(pending)} rows to review`),
      h('p', { class: 'b-sub' }, 'Not counted on dashboards until you accept them.'),
      h('a', { href: hrefOf('files/review'), class: 'btn btn-secondary btn-sm' }, 'Review rows', icon('chevron-right', 16))));
  }
  for (const p of waiting) {
    items.push(h('div', { class: 'b-attn-item' },
      h('p', { class: 'b-attn-title' }, `New project ${p.code} ${p.name} is pending`),
      h('p', { class: 'b-sub' }, 'Created from an unknown Project Code. Only administrators see it until it is activated.'),
      h('a', { href: hrefOf(`projects/${p.id}`), class: 'btn btn-secondary btn-sm' }, 'Open project', icon('chevron-right', 16))));
  }
  return card({
    title: 'Needs your attention',
    subtitle: 'Files waiting for a decision and rows that are not counted yet.',
    body: items.length > 0 ? items : h('p', { class: 'b-all-clear' }, icon('check-circle', 18), 'Nothing needs you right now.'),
  });
}

function recentCard(): HTMLElement {
  const recent = allFiles().slice(0, 5);
  return card({
    title: 'Recent files',
    subtitle: 'The last five files.',
    actions: h('a', { href: hrefOf('files'), class: 'btn btn-secondary btn-sm' }, 'All files', icon('chevron-right', 16)),
    body: recent.length === 0
      ? h('p', { class: 'b-sub' }, 'No files yet. Upload an Excel log to start.')
      : h('ul', { class: 'b-recent' }, recent.map((f) =>
          h('li', null,
            h('div', { class: 'b-recent-text' },
              h('a', { href: hrefOf(`files/${encodeURIComponent(f.file.id)}`), class: 'b-recent-name' }, f.file.fileName),
              h('span', { class: 'b-sub' }, `${f.project.code} · ${LOG_LABELS[f.file.logType]} · ${dateTime(f.at)} · from ${originLabel(f.file)}`)),
            fileStatusPill(f.status)))),
  });
}

export const importPage: PageDef = {
  path: 'import',
  title: 'Import',
  render: (ctx) => {
    live(ctx, () => [
      pageHead({
        title: 'Import',
        lead: [
          'Upload an Excel log. The project and the log are found from the file itself. Times in UTC.',
          h('br'),
          'SharePoint sync is off in this sample. Manual upload is the fallback.',
        ],
        actions: button('Upload Excel', { variant: 'primary', icon: 'import', onClick: openUpload }),
      }),
      grid('2', attentionCard(), recentCard()),
    ]);
    if (ctx.route.query.get('upload') === '1') openUpload();
  },
};
