'use client';

import type { FileDetail } from '@innovo/contracts';
import { WaitingDecision, useDecideWaitingFile, waitingLine } from '@/shared/import';
import { detailMessages } from '../messages';

const m = detailMessages.waiting;

/** A file that needs an administrator: what confirming does, why it waits, and Confirm (uses it) or Refuse (keeps the current data). */
export function WaitingCard({ file }: { file: FileDetail }) {
  const decide = useDecideWaitingFile(file.project.id);
  const runId = file.latestRunId;
  // The switch from an old-format log is told by the line above, with its figures; the other reasons are the server's.
  const reasons = file.holds.filter((h) => h.code !== 'LEGACY_SWITCH');
  return (
    <section aria-label={m.title} className="space-y-3 rounded-md border border-review bg-review-tint p-4">
      <h2 className="text-sm font-semibold">{m.title}</h2>
      <p className="text-sm">{m.explain}</p>
      <p className="text-sm">{waitingLine(file)}</p>
      {reasons.length > 0 && (
        <ul className="list-disc space-y-1 ps-5 text-sm">
          {reasons.map((h) => (
            <li key={h.code}>{h.message}</li>
          ))}
        </ul>
      )}
      <WaitingDecision
        file={file}
        pending={decide.isPending ? decide.variables.kind : null}
        error={decide.error}
        disabled={runId === null}
        onReset={decide.reset}
        onDecide={(kind, onSuccess) => decide.mutate({ runId, kind }, { onSuccess })}
      />
    </section>
  );
}
