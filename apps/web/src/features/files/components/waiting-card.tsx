'use client';

import type { FileDetail } from '@innovo/contracts';
import { Button, useToast } from '@innovo/ui';
import { useDecideWaitingFile } from '../hooks/use-files';
import { detailMessages } from '../messages';

const m = detailMessages.waiting;

/** A SharePoint file that needs an administrator: Confirm uses it, Refuse keeps the current data. */
export function WaitingCard({ file }: { file: FileDetail }) {
  const { confirm, reject } = useDecideWaitingFile(file.project.id);
  const toast = useToast();
  const runId = file.latestRunId;
  const busy = confirm.isPending || reject.isPending;
  const decide = (kind: 'confirm' | 'reject') =>
    runId !== null &&
    (kind === 'confirm' ? confirm : reject).mutate(runId, {
      onSuccess: () => toast.show({ tone: 'success', title: kind === 'confirm' ? m.confirmed : m.rejected }),
    });
  return (
    <section aria-label={m.title} className="space-y-3 rounded-md border border-review bg-review-tint p-4">
      <h2 className="text-sm font-semibold">{m.title}</h2>
      <p className="text-sm">{m.explain}</p>
      {file.holds.length > 0 && (
        <ul className="list-disc space-y-1 ps-5 text-sm">
          {file.holds.map((h) => (
            <li key={h.code}>{h.message}</li>
          ))}
        </ul>
      )}
      {(confirm.isError || reject.isError) && (
        <p role="alert" className="text-sm font-medium">
          {m.failed}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button loading={confirm.isPending} disabled={busy || runId === null} onClick={() => decide('confirm')}>
          {m.confirm}
        </Button>
        <Button variant="danger" loading={reject.isPending} disabled={busy || runId === null} onClick={() => decide('reject')}>
          {m.reject}
        </Button>
      </div>
    </section>
  );
}
