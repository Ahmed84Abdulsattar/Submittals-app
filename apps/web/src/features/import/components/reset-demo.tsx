'use client';

import { useState } from 'react';
import { Button } from '@innovo/ui';
import { importMessages as m } from '../messages';
import { useResetDemoData } from '../hooks/use-import';

interface ConfirmationProps {
  error: unknown;
  pending: boolean;
  onYes: () => void;
  onCancel: () => void;
}

function Confirmation({ error, pending, onYes, onCancel }: ConfirmationProps) {
  return (
    <div role="group" aria-label={m.reset.groupLabel} className="space-y-3">
      <p className="text-sm font-medium">{m.reset.warning}</p>
      {error !== null && (
        <p role="alert" className="text-sm font-medium">
          {m.resetFailed}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="danger" loading={pending} onClick={onYes}>
          {m.reset.confirm}
        </Button>
        <Button variant="secondary" disabled={pending} onClick={onCancel}>
          {m.reset.cancel}
        </Button>
      </div>
    </div>
  );
}

/** Demo-mode action with an in-page confirmation (never window.confirm). */
export function ResetDemo({ projectId }: { projectId: string }) {
  const reset = useResetDemoData(projectId);
  const [asking, setAsking] = useState(false);
  const run = () => reset.mutate(undefined, { onSuccess: () => setAsking(false) });

  return (
    <section aria-label={m.reset.title} className="border-t border-line pt-4">
      <h2 className="text-sm font-semibold text-fg-muted">{m.reset.title}</h2>
      <p className="mb-3 mt-1 text-sm text-fg-muted">{m.reset.description}</p>
      {asking ? (
        <Confirmation
          error={reset.error}
          pending={reset.isPending}
          onYes={run}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <Button variant="ghost" icon="revise" className="-ms-4" onClick={() => setAsking(true)}>
          {m.reset.action}
        </Button>
      )}
    </section>
  );
}
