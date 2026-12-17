'use client';

import type { FileDetail } from '@innovo/contracts';
import { WaitingDecision, waitingLine, type DecisionKind } from '@/shared/import';
import { useDecideWaitingFile } from '../hooks/use-files';
import { detailMessages } from '../messages';

const m = detailMessages.waiting;

/** A file that needs an administrator: what confirming does, why it waits, and Confirm (uses it) or Refuse (keeps the current data). */
export function WaitingCard({ file }: { file: FileDetail }) {
  const { confirm, reject } = useDecideWaitingFile(file.project.id);
  const runId = file.latestRunId;
  const saving: DecisionKind | null = reject.isPending ? 'reject' : null;
  const decide = (kind: DecisionKind, onSuccess: () => void) => {
    if (runId !== null) (kind === 'confirm' ? confirm : reject).mutate(runId, { onSuccess });
  };
  const reset = () => {
    confirm.reset();
    reject.reset();
  };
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
        pending={confirm.isPending ? 'confirm' : saving}
        error={confirm.error ?? reject.error}
        disabled={runId === null}
        onReset={reset}
        onDecide={decide}
      />
    </section>
  );
}
