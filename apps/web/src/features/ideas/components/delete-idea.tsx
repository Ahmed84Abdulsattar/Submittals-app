'use client';

import type { Idea } from '@innovo/contracts';
import { useToast } from '@innovo/ui';
import { useDeleteIdea } from '../hooks/use-ideas';
import { reasonOf } from '../lib/reason';
import { ideasMessages as m } from '../messages';
import { ConfirmDelete } from './confirm-delete';

interface DeleteIdeaProps {
  idea: Idea | null;
  onClose: () => void;
  /** Called after the idea is gone (the page closes the open row). */
  onDeleted: (ideaId: string) => void;
}

/** Deletes an idea after a confirmation (offered only where the API says `canDelete`). */
export function DeleteIdea({ idea, onClose, onDeleted }: DeleteIdeaProps) {
  const toast = useToast();
  const remove = useDeleteIdea();
  if (idea === null) return null;
  const confirm = () =>
    remove.mutate(idea.id, {
      onSuccess: () => {
        toast.show({ tone: 'success', title: m.remove.done });
        onDeleted(idea.id);
      },
      onError: (error) => toast.show({ tone: 'error', title: reasonOf(error, m.remove.failed) }),
    });
  return (
    <ConfirmDelete title={m.remove.title(idea.title)} text={m.remove} pending={remove.isPending} onConfirm={confirm} onClose={onClose} />
  );
}
