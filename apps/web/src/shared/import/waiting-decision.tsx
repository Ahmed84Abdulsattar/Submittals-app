'use client';

import { useState } from 'react';
import type { FileSummary } from '@innovo/contracts';
import { Button, useToast } from '@innovo/ui';
import { ConfirmFileDialog, asksFirst, decisionError } from './confirm-file-dialog';
import { waitingFileMessages } from './messages';

const m = waitingFileMessages.decide;

export type DecisionKind = 'confirm' | 'reject';

interface Props {
  file: FileSummary;
  /** The decision being saved, null when none is. */
  pending: DecisionKind | null;
  /** Why the last decision failed, null when it did not. */
  error: unknown;
  disabled?: boolean;
  /** Small buttons that name the file (a list of files). */
  inList?: boolean;
  /** Clears the failure of the last try. */
  onReset: () => void;
  onDecide: (kind: DecisionKind, onSuccess: () => void) => void;
}

/** Confirm and Refuse of a waiting file. Confirm asks first when data would leave (the old-format log, or rows of the file in use). */
export function WaitingDecision({ file, pending, error, disabled = false, inList = false, onReset, onDecide }: Props) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const off = disabled || pending !== null;
  const size = inList ? 'sm' : undefined;
  const go = (kind: DecisionKind) =>
    onDecide(kind, () => {
      setAsking(false);
      toast.show({ tone: 'success', title: kind === 'confirm' ? m.confirmed : m.rejected });
    });
  const confirm = () => {
    if (!asksFirst(file)) return go('confirm');
    onReset();
    setAsking(true);
  };
  return (
    <>
      {error != null && !asking && (
        <p role="alert" className="text-sm font-medium">
          {decisionError(error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size={size} loading={pending === 'confirm'} disabled={off} aria-label={inList ? m.confirmFor(file.fileName) : undefined} onClick={confirm}>
          {m.confirm}
        </Button>
        <Button size={size} variant="danger" loading={pending === 'reject'} disabled={off} aria-label={inList ? m.rejectFor(file.fileName) : undefined} onClick={() => go('reject')}>
          {m.reject}
        </Button>
      </div>
      {asking && <ConfirmFileDialog file={file} busy={pending === 'confirm'} error={error} onConfirm={() => go('confirm')} onClose={() => setAsking(false)} />}
    </>
  );
}
