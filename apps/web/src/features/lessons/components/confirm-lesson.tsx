'use client';

import { Button, Modal, useToast } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { useDeleteLesson, useWithdrawChange } from '../hooks/use-lessons';
import { refusalOf } from '../lib/controls';
import { lessonsMessages as m } from '../messages';

interface ConfirmLessonProps {
  /** What is confirmed: deleting the lesson, or withdrawing its proposed change. */
  kind: 'delete' | 'withdraw';
  lesson: Lesson;
  onClose: () => void;
  /** Called after it is done (the page closes the dialog and places the focus). */
  onDone: () => void;
}

/** Confirm dialog for the two actions that remove text for good. */
export function ConfirmLesson({ kind, lesson, onClose, onDone }: ConfirmLessonProps) {
  const toast = useToast();
  const remove = useDeleteLesson();
  const withdraw = useWithdrawChange();
  const text = kind === 'delete' ? m.remove : m.withdraw;
  const saving = remove.isPending || withdraw.isPending;
  const callbacks = {
    onSuccess: () => {
      toast.show({ tone: 'success', title: text.done });
      onDone();
    },
    onError: (error: unknown) =>
      toast.show({ tone: 'error', title: text.failed, description: refusalOf(error) ?? m.review.tryAgain }),
  };
  const confirm = () =>
    kind === 'delete' ? remove.mutate(lesson.id, callbacks) : withdraw.mutate(lesson.id, callbacks);
  return (
    <Modal
      open
      size="sm"
      busy={saving}
      onClose={onClose}
      title={text.title(lesson.title)}
      description={text.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {text.cancel}
          </Button>
          <Button variant="danger" onClick={confirm} loading={saving}>
            {text.confirm}
          </Button>
        </>
      }
    />
  );
}
