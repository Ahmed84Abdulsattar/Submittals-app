'use client';

import { Button, Modal, useToast } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { useDeleteLesson } from '../hooks/use-lessons';
import { lessonsMessages as m } from '../messages';

interface DeleteLessonProps {
  lesson: Lesson | null;
  onClose: () => void;
  /** Called after the lesson is gone (the page closes the detail drawer). */
  onDeleted: () => void;
}

/** Confirm dialog for deleting a lesson (admins only; the page decides who can open it). */
export function DeleteLesson({ lesson, onClose, onDeleted }: DeleteLessonProps) {
  const toast = useToast();
  const remove = useDeleteLesson();
  if (lesson === null) return null;
  const confirm = () =>
    remove.mutate(lesson.id, {
      onSuccess: () => {
        toast.show({ tone: 'success', title: m.remove.done });
        onDeleted();
      },
      onError: () => toast.show({ tone: 'error', title: m.remove.failed }),
    });
  return (
    <Modal
      open
      size="sm"
      onClose={onClose}
      title={m.remove.title(lesson.title)}
      description={m.remove.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={remove.isPending}>
            {m.remove.cancel}
          </Button>
          <Button variant="danger" onClick={confirm} loading={remove.isPending}>
            {m.remove.confirm}
          </Button>
        </>
      }
    />
  );
}
