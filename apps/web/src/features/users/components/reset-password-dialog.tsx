'use client';

import type { User } from '@innovo/contracts';
import { Button, Modal, Notice } from '@innovo/ui';
import { useResetUserPassword } from '../hooks/use-users';
import { usersMessages as m } from '../messages';

interface ResetPasswordDialogProps {
  user: User;
  onClose: () => void;
  /** The new temporary password, to be shown once. */
  onReset: (user: User, temporaryPassword: string) => void;
}

/** Confirms the reset, then hands the new temporary password to the caller (it is never kept here). */
export function ResetPasswordDialog({ user, onClose, onReset }: ResetPasswordDialogProps) {
  const reset = useResetUserPassword();
  return (
    <Modal
      open
      size="sm"
      busy={reset.isPending}
      onClose={onClose}
      title={m.reset.title(user.name)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={reset.isPending}>
            {m.form.cancel}
          </Button>
          <Button
            loading={reset.isPending}
            onClick={() =>
              reset.mutate(user.id, { onSuccess: ({ temporaryPassword }) => onReset(user, temporaryPassword) })
            }
          >
            {m.reset.submit}
          </Button>
        </>
      }
    >
      <p className="text-sm">{m.reset.message}</p>
      {reset.isError && (
        <Notice tone="danger" role="alert" className="mt-3">
          {m.reset.failed}
        </Notice>
      )}
    </Modal>
  );
}
