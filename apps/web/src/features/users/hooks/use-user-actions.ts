'use client';

import { useState } from 'react';
import type { CreatedUser, User } from '@innovo/contracts';
import { useToast } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import type { TemporaryPassword } from '../components/temporary-password-dialog';
import { usersMessages as m } from '../messages';
import { useUpdateUser } from './use-users';

export type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; user: User }
  | { kind: 'reset'; user: User }
  | { kind: 'secret'; secret: TemporaryPassword };

/** Disable / enable straight from the row; the last active admin is protected by the API (409), shown as a toast. */
function useToggleStatus() {
  const toast = useToast();
  const update = useUpdateUser();
  // Reversible, so no confirm: the toast offers Undo instead (docs/design/v2-direction.md 14.5).
  const toggle = (user: User) => {
    const disabling = user.status === 'ACTIVE';
    const title = disabling ? m.statusChange.disabled(user.name) : m.statusChange.enabled(user.name);
    const status = disabling ? 'DISABLED' : 'ACTIVE';
    update.mutate(
      { userId: user.id, input: { status } },
      {
        onSuccess: () =>
          toast.show({ tone: 'success', title, action: { label: m.statusChange.undo, onClick: () => toggle({ ...user, status }) } }),
        onError: (error) =>
          toast.show({
            tone: 'error',
            title: error instanceof ApiError && error.code === 'CONFLICT' ? m.statusChange.lastAdmin : m.statusChange.failed,
          }),
      },
    );
  };
  return { toggle, busyId: update.isPending ? (update.variables?.userId ?? null) : null };
}

/** Which dialog is open, and the row actions that need no dialog (disable / enable). */
export function useUserActions() {
  const toast = useToast();
  const status = useToggleStatus();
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
    toggleStatus: status.toggle,
    busyId: status.busyId,
    updated: (user: User) => {
      close();
      toast.show({ tone: 'success', title: m.updated(user.name) });
    },
  };
}
