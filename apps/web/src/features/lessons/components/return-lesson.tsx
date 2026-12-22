'use client';

import { useState, type FormEvent } from 'react';
import { MAX_LESSON_REVIEW_NOTE, ReviewLessonSchema, type Lesson } from '@innovo/contracts';
import { Button, Modal, Textarea, useToast } from '@innovo/ui';
import { useReviewLesson } from '../hooks/use-lessons';
import { refusalOf } from '../lib/controls';
import { lessonsMessages as m } from '../messages';

interface ReturnLessonProps {
  lesson: Lesson;
  onClose: () => void;
  onDone: () => void;
}

const FORM_ID = 'return-lesson-form';

/** The note and the return: a note is required (the API's own schema), it tells the author what to change. */
function useReturn({ lesson, onDone }: ReturnLessonProps) {
  const toast = useToast();
  const review = useReviewLesson();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const onSuccess = () => {
    const title = lesson.status === 'APPROVED' ? m.review.changeReturned : m.review.returned;
    toast.show({ tone: 'success', title });
    onDone();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const checked = ReviewLessonSchema.safeParse({ decision: 'return', note, expectedUpdatedAt: lesson.updatedAt });
    setError(checked.success ? undefined : m.returnForm.noteRequired);
    if (!checked.success) return;
    const onError = (problem: unknown) =>
      setError(refusalOf(problem) ?? `${m.review.failed}. ${m.review.tryAgain}`);
    review.mutate({ lessonId: lesson.id, input: checked.data }, { onSuccess, onError });
  };
  return { note, setNote, error, submit, saving: review.isPending };
}

/** Return a submitted lesson, or a proposed change, to its author (reviewers only). */
export function ReturnLesson(props: ReturnLessonProps) {
  const { lesson, onClose } = props;
  const form = useReturn(props);
  return (
    <Modal
      open
      busy={form.saving}
      onClose={onClose}
      title={m.returnForm.title(lesson.title)}
      description={lesson.status === 'APPROVED' ? m.returnForm.changeDescription : m.returnForm.description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={form.saving}>
            {m.returnForm.cancel}
          </Button>
          <Button type="submit" form={FORM_ID} loading={form.saving}>
            {m.returnForm.confirm}
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={form.submit}>
        <Textarea
          label={m.returnForm.note}
          value={form.note}
          maxLength={MAX_LESSON_REVIEW_NOTE}
          error={form.error}
          disabled={form.saving}
          required
          onChange={(e) => form.setNote(e.target.value)}
        />
      </form>
    </Modal>
  );
}
