import type { Correction } from '@innovo/contracts';
import { Button, Modal, Textarea } from '@innovo/ui';
import { useState } from 'react';
import { useWithdrawCorrection } from '../hooks/use-corrections';
import { checkWithdrawal } from '../lib/correction-form';
import { registerMessages } from '../messages';

const text = registerMessages.withdraw;

interface WithdrawDialogProps {
  correction: Correction;
  onClose: () => void;
}

/** The reason, its check and the request: the dialog only lays them out. */
function useWithdrawForm({ correction, onClose }: WithdrawDialogProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [failed, setFailed] = useState(false);
  const withdraw = useWithdrawCorrection(correction.projectId);
  const submit = () => {
    const checked = checkWithdrawal(reason);
    setError('error' in checked ? checked.error : undefined);
    setFailed(false);
    if ('error' in checked) return;
    withdraw.mutate({ correctionId: correction.id, input: checked.input }, { onSuccess: onClose, onError: () => setFailed(true) });
  };
  return { reason, setReason, error, failed, withdraw, submit };
}

/** Withdraws a correction with a mandatory reason: the Excel value applies again, the record stays in the history. */
export function WithdrawDialog({ correction, onClose }: WithdrawDialogProps) {
  const { reason, setReason, error, failed, withdraw, submit } = useWithdrawForm({ correction, onClose });
  return (
    <Modal
      open
      busy={withdraw.isPending}
      onClose={onClose}
      title={text.title}
      description={text.description}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={withdraw.isPending} onClick={onClose}>{text.cancel}</Button>
          <Button type="submit" form="withdraw-form" variant="danger" loading={withdraw.isPending}>{text.submit}</Button>
        </div>
      }
    >
      <form
        id="withdraw-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Textarea label={text.reason} hint={text.reasonHint} required disabled={withdraw.isPending} value={reason} error={error} onChange={(e) => setReason(e.target.value)} />
        {failed && <p role="alert" className="text-sm font-medium">{text.failed}</p>}
      </form>
    </Modal>
  );
}
