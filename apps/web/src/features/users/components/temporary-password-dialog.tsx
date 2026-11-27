'use client';

import { useState } from 'react';
import { Button, Icon, Modal } from '@innovo/ui';
import { usersMessages as m } from '../messages';
import { SealedPassword } from './sealed-password';

export interface TemporaryPassword {
  kind: 'created' | 'reset';
  email: string;
  password: string;
}

type CopyState = 'idle' | 'copied' | 'failed';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Shows a temporary password once (docs/design/v2-direction.md 14.3 Users: the one-time password). The server keeps
 * only a hash, so closing this dialog loses it for good: the note under the field says so, and there is no other way to
 * close it than a deliberate button or the close icon (which asks first when the password was never copied).
 */
export function TemporaryPasswordDialog({ secret, onClose }: { secret: TemporaryPassword; onClose: () => void }) {
  const [copy, setCopy] = useState<CopyState>('idle');
  const requestClose = () => {
    if (copy !== 'copied' && !window.confirm(m.secret.confirmClose)) return;
    onClose();
  };
  const onCopy = async () => setCopy((await copyText(secret.password)) ? 'copied' : 'failed');
  const copied = copy === 'copied';

  return (
    <Modal
      open
      closeOnScrim={false}
      closeOnEsc={false}
      onClose={requestClose}
      title={secret.kind === 'created' ? m.secret.createdTitle : m.secret.resetTitle}
      description={m.secret.account(secret.email)}
      footer={<Button onClick={onClose}>{m.secret.done}</Button>}
    >
      <p role="alert" className="mb-4 flex items-start gap-2 rounded-md border border-review bg-review-tint p-3 text-sm font-medium">
        <Icon name="alert" size={18} className="mt-0.5 shrink-0" />
        <span>{m.secret.warning}</span>
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SealedPassword password={secret.password} />
        <Button variant="secondary" icon={copied ? 'check' : undefined} onClick={() => void onCopy()}>
          {copied ? m.secret.copied : m.secret.copy}
        </Button>
      </div>
      <p className="mt-2 border-t border-hair pt-2 text-caption text-fg-muted">{m.secret.shownOnce}</p>
      <p aria-live="polite" className="mt-1 min-h-5 text-sm text-fg-muted">
        {copy === 'failed' ? m.secret.copyFailed : ''}
      </p>
    </Modal>
  );
}
