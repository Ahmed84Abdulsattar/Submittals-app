import type { Correction, ResolveCorrection } from '@innovo/contracts';
import { Button, Modal, Textarea, useToast } from '@innovo/ui';
import { useState } from 'react';
import { useResolveCorrection } from '../hooks/use-corrections';
import { checkResolution, correctionErrorMessage } from '../lib/correction-form';
import { registerMessages } from '../messages';

const text = registerMessages.conflicts;

export interface Decision {
  correction: Correction;
  decision: ResolveCorrection['decision'];
}

function useDecide(d: Decision, onClose: () => void) {
  const [failure, setFailure] = useState<string | null>(null);
  const toast = useToast();
  const resolve = useResolveCorrection(d.correction.projectId);
  const decide = (note: string) => {
    const input = checkResolution(d.decision, note);
    if (input === null) return;
    setFailure(null);
    const onSuccess = () => {
      toast.show({ tone: 'success', title: text.resolved });
      onClose();
    };
    resolve.mutate(
      { correctionId: d.correction.id, input },
      { onSuccess, onError: (e) => setFailure(correctionErrorMessage(e)) },
    );
  };
  return { decide, failure, pending: resolve.isPending };
}

/** Confirms "Keep correction" or "Accept Excel" for one conflict, with an optional note for the history. */
export function ConflictDialog({ decision: d, onClose }: { decision: Decision; onClose: () => void }) {
  const [note, setNote] = useState('');
  const { decide, failure, pending } = useDecide(d, onClose);
  const keep = d.decision === 'KEEP_CORRECTION';
  return (
    <Modal
      open
      busy={pending}
      onClose={onClose}
      title={keep ? text.keepTitle : text.acceptTitle}
      description={keep ? text.keepDescription : text.acceptDescription}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={pending} onClick={onClose}>{text.cancel}</Button>
          <Button type="submit" form="conflict-form" loading={pending}>{text.confirm}</Button>
        </div>
      }
    >
      <form
        id="conflict-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          decide(note);
        }}
      >
        <Textarea label={text.note} hint={text.noteHint} maxLength={1000} disabled={pending} value={note} onChange={(e) => setNote(e.target.value)} />
        {failure !== null && <p role="alert" className="text-sm font-medium">{failure}</p>}
      </form>
    </Modal>
  );
}
