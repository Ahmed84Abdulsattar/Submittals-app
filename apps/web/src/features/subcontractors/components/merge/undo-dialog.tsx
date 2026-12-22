'use client';

import { useId, useState, type FormEvent } from 'react';
import { MAX_MERGE_REASON, type SubcontractorMerge } from '@innovo/contracts';
import { Button, Modal, Textarea, useToast } from '@innovo/ui';
import { refusalOf, useUndoMerge } from '../../hooks/use-merges';
import { mergeMessages } from '../../messages-merge';

const { undoForm: text, form: formText } = mergeMessages;

/** Undo a merge (admins): what will happen, and the reason that goes to the audit log. */
export function UndoDialog({ merge, onClose }: { merge: SubcontractorMerge; onClose: () => void }) {
  const formId = useId();
  const toast = useToast();
  const undo = useUndoMerge();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim() === '') return setError(formText.reasonRequired);
    setError(undefined);
    undo.mutate(
      { mergeId: merge.id, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.show({ tone: 'success', title: text.done });
          onClose();
        },
        onError: (problem) => setError(refusalOf(problem, text.failed)),
      },
    );
  };
  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={undo.isPending}>
        {formText.cancel}
      </Button>
      <Button type="submit" form={formId} loading={undo.isPending}>
        {text.confirm}
      </Button>
    </>
  );
  return (
    <Modal open busy={undo.isPending} onClose={onClose} title={text.title} description={text.description(merge.from.name, merge.into.name)} footer={footer}>
      <form id={formId} noValidate onSubmit={submit}>
        <Textarea label={formText.reason} value={reason} rows={2} maxLength={MAX_MERGE_REASON} error={error} disabled={undo.isPending} required onChange={(e) => setReason(e.target.value)} />
      </form>
    </Modal>
  );
}
