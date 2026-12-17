'use client';

import type { ImportHistoryEntry } from '@innovo/contracts';
import { formatDateTime } from '@innovo/ui';
import { useFirstRows } from '@/shared/lists';
import { detailMessages, filesMessages, outcomeNames, triggerNames } from '../messages';

const m = detailMessages.history;

/** "19 Oct 2026 · 09:00 · Amira Admin · Uploaded" then the result and the counts. */
function Entry({ entry, last }: { entry: ImportHistoryEntry; last: boolean }) {
  return (
    <li className="relative flex gap-3 pb-4 last:pb-0">
      {!last && <span aria-hidden="true" className="absolute start-[5px] top-4 bottom-0 w-px bg-hair" />}
      <span aria-hidden="true" className="relative mt-1 size-3 shrink-0 rounded-full border border-fg bg-page" />
      <div className="min-w-0 text-sm">
        <p>
          <time dateTime={entry.at} className="font-medium">
            {formatDateTime(entry.at)}
          </time>
          <span className="text-fg-muted">
            {' · '}
            {/* No person and a scheduled run read "Scheduled check · Scheduled check": say it once. */}
            {[entry.by?.name ?? m.system, triggerNames[entry.trigger]].filter((v, i, all) => all.indexOf(v) === i).join(' · ')}
          </span>
        </p>
        <p>
          <span className="font-medium">{outcomeNames[entry.outcome]}</span>
          <span className="text-fg-muted">
            {' · '}
            {filesMessages.submittalCounts(entry.counts.added, entry.counts.changed, entry.counts.removed)}
          </span>
        </p>
      </div>
    </li>
  );
}

/** Each time the file was read, newest first, as a vertical timeline (12 px nodes on a 1 px line): ten, then "Show all". */
export function ImportHistory({ history }: { history: readonly ImportHistoryEntry[] }) {
  const entries = [...history].sort((a, b) => b.at.localeCompare(a.at));
  const { shown, toggle } = useFirstRows(entries);
  return (
    <section aria-labelledby="file-history" className="space-y-3">
      <h2 id="file-history" className="text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-muted">
        {detailMessages.historyTitle}
      </h2>
      {entries.length === 0 ? (
        <p className="text-sm text-fg-muted">{detailMessages.historyEmpty}</p>
      ) : (
        <>
          <ol aria-label={detailMessages.historyCaption}>
            {shown.map((e, i) => (
              <Entry key={e.runId} entry={e} last={i === shown.length - 1} />
            ))}
          </ol>
          {toggle}
        </>
      )}
    </section>
  );
}
