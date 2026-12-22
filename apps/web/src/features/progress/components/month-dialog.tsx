'use client';

import { useState } from 'react';
import { Button, Input, Modal, formatMonth } from '@innovo/ui';
import { RecloseSnapshotSchema, type LogType } from '@innovo/contracts';
import { logTypeLabel } from '@/shared/filters';
import { progressMessages } from '../messages';

const text = progressMessages.dialog;

export interface MonthDialogProps {
  /** The closed month to re-close, or null: no dialog. */
  request: string | null;
  logType: LogType;
  pending: boolean;
  /** Message of the failed request, shown inside the dialog. */
  error: string | null;
  onCancel: () => void;
  onReclose: (month: string, reason: string) => void;
}

/** First problem of the reason, from the same Zod schema the API uses. */
function reasonError(logType: LogType, reason: string): string | undefined {
  const parsed = RecloseSnapshotSchema.safeParse({ logType, reason });
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

function ReasonField({ value, error, disabled, onChange }: { value: string; error?: string; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <Input
      disabled={disabled}
      label={text.reason}
      hint={text.reasonHint}
      value={value}
      error={error}
      required
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Re-close of the log in view (one log at a time, D40): needs a reason (min 10 characters). Closing is on Month-end. */
function MonthDialogBody({ request, logType, pending, error, onCancel, onReclose }: MonthDialogProps) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  if (request === null) return null;
  const month = formatMonth(request);
  const log = logTypeLabel(logType);
  const problem = touched ? reasonError(logType, reason) : undefined;
  const submit = () => {
    setTouched(true);
    if (reasonError(logType, reason) === undefined) onReclose(request, reason.trim());
  };
  return (
    <Modal
      open
      busy={pending}
      onClose={onCancel}
      title={text.recloseTitle(month, log)}
      description={text.recloseBody}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onCancel}>
            {text.cancel}
          </Button>
          <Button loading={pending} onClick={submit}>
            {text.confirmReclose}
          </Button>
        </>
      }
    >
      <ReasonField value={reason} error={problem} disabled={pending} onChange={setReason} />
      {error && (
        <p role="alert" className="mt-3 text-sm">
          {text.failed} {error}
        </p>
      )}
    </Modal>
  );
}

/** The dialog starts empty every time it opens: a new request is a new instance. */
export function MonthDialog(props: MonthDialogProps) {
  return <MonthDialogBody key={props.request ?? 'none'} {...props} />;
}
