'use client';

import { useState } from 'react';
import { Button, Input, Modal } from '@innovo/ui';
import { RecloseSnapshotSchema, type LogType } from '@innovo/contracts';
import { logTypeLabel } from '@/shared/filters';
import { formatMonth } from '@/shared/kpi';
import { progressMessages } from '../messages';

const text = progressMessages.dialog;

export type DialogRequest = { kind: 'close'; month: string } | { kind: 'reclose'; month: string };

export interface MonthDialogProps {
  request: DialogRequest | null;
  logType: LogType;
  pending: boolean;
  /** Message of the failed request, shown inside the dialog. */
  error: string | null;
  onCancel: () => void;
  onClose: (month: string) => void;
  onReclose: (month: string, reason: string) => void;
}

/** First problem of the reason, from the same Zod schema the API uses. */
function reasonError(logType: LogType, reason: string): string | undefined {
  const parsed = RecloseSnapshotSchema.safeParse({ logType, reason });
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

function ReasonField({ value, error, onChange }: { value: string; error?: string; onChange: (v: string) => void }) {
  return (
    <Input
      label={text.reason}
      hint={text.reasonHint}
      value={value}
      error={error}
      required
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Confirmation for Close month and Re-close of the log in view (one log at a time, D40); Re-close needs a reason (min 10 characters). */
function MonthDialogBody({ request, logType, pending, error, onCancel, onClose, onReclose }: MonthDialogProps) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  if (request === null) return null;
  const month = formatMonth(request.month);
  const log = logTypeLabel(logType);
  const isReclose = request.kind === 'reclose';
  const problem = isReclose && touched ? reasonError(logType, reason) : undefined;
  const submit = () => {
    if (!isReclose) return onClose(request.month);
    setTouched(true);
    if (reasonError(logType, reason) === undefined) onReclose(request.month, reason.trim());
  };
  return (
    <Modal
      open
      onClose={onCancel}
      title={isReclose ? text.recloseTitle(month, log) : text.closeTitle(month, log)}
      description={isReclose ? text.recloseBody : text.closeBody(log)}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>
            {text.cancel}
          </Button>
          <Button loading={pending} onClick={submit}>
            {isReclose ? text.confirmReclose : text.confirmClose}
          </Button>
        </>
      }
    >
      {isReclose && <ReasonField value={reason} error={problem} onChange={setReason} />}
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
  const { request } = props;
  return <MonthDialogBody key={request ? `${request.kind}-${request.month}` : 'none'} {...props} />;
}
