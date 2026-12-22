'use client';

import type { User } from '@innovo/contracts';
import { Button, Modal, Notice } from '@innovo/ui';
import { useUpdateUser } from '../hooks/use-users';
import { refusalOf } from '../lib/user-form';
import { usersMessages as m } from '../messages';

interface DisableUserDialogProps {
  user: User;
  onClose: () => void;
  onDisabled: (user: User) => void;
}

/** Disabling signs a person out at once, so it names them and says what happens before it does anything. */
export function DisableUserDialog({ user, onClose, onDisabled }: DisableUserDialogProps) {
  const update = useUpdateUser();
  const disable = () =>
    update.mutate({ userId: user.id, input: { status: 'DISABLED' } }, { onSuccess: () => onDisabled(user) });
  return (
    <Modal
      open
      size="sm"
      busy={update.isPending}
      onClose={onClose}
      title={m.disable.title(user.name)}
      description={m.disable.message(user.name)}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
            {m.form.cancel}
          </Button>
          <Button variant="danger" onClick={disable} loading={update.isPending}>
            {m.disable.submit}
          </Button>
        </>
      }
    >
      {update.isError && (
        <Notice tone="danger" role="alert">
          {refusalOf(update.error) ?? m.disable.failed}
        </Notice>
      )}
    </Modal>
  );
}
