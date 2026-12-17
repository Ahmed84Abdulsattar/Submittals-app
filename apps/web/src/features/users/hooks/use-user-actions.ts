'use client';

import { useState } from 'react';
import type { CreatedUser, User } from '@innovo/contracts';
import { useToast } from '@innovo/ui';
import type { TemporaryPassword } from '../components/temporary-password-dialog';
import { usersMessages as m } from '../messages';
import { useUpdateUser } from './use-users';

export type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; user: User }
  | { kind: 'reset'; user: User }
  | { kind: 'disable'; user: User }
  | { kind: 'secret'; secret: TemporaryPassword };

/** Enable straight from the row: it harms nobody and Disable takes it back. Disable asks first (DisableUserDialog). */
function useEnable() {
  const toast = useToast();
  const update = useUpdateUser();
  const enable = (user: User) =>
    update.mutate(
      { userId: user.id, input: { status: 'ACTIVE' } },
      {
        onSuccess: () => toast.show({ tone: 'success', title: m.statusChange.enabled(user.name) }),
        onError: () => toast.show({ tone: 'error', title: m.statusChange.failed }),
      },
    );
  return { enable, busyId: update.isPending ? (update.variables?.userId ?? null) : null };
}

/** Which dialog is open, and the one row action that needs no dialog (enable). */
export function useUserActions() {
  const toast = useToast();
  const { enable, busyId } = useEnable();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);

  return {
    dialog,
    close,
    openCreate: () => setDialog({ kind: 'create' }),
    openEdit: (user: User) => setDialog({ kind: 'edit', user }),
    openReset: (user: User) => setDialog({ kind: 'reset', user }),
    showCreated: ({ user, temporaryPassword }: CreatedUser) =>
      setDialog({ kind: 'secret', secret: { kind: 'created', email: user.email, password: temporaryPassword } }),
    showReset: (user: User, password: string) =>
      setDialog({ kind: 'secret', secret: { kind: 'reset', email: user.email, password } }),
    toggleStatus: (user: User) => (user.status === 'ACTIVE' ? setDialog({ kind: 'disable', user }) : enable(user)),
    busyId,
    /** The toast offers to take it back: the account is enabled again. */
    disabled: (user: User) => {
      close();
      const action = { label: m.statusChange.undo, onClick: () => enable(user) };
      toast.show({ tone: 'success', title: m.statusChange.disabled(user.name), action });
    },
    updated: (user: User) => {
      close();
      toast.show({ tone: 'success', title: m.updated(user.name) });
    },
  };
}
