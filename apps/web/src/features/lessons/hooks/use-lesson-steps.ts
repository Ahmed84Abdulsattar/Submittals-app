'use client';

import { useToast } from '@innovo/ui';
import type { Lesson } from '@innovo/contracts';
import { refusalOf, type LessonControls, type LessonStep } from '../lib/controls';
import { focusAfterStep } from '../lib/review';
import { lessonsMessages as m } from '../messages';
import { useReviewLesson, useSubmitLesson } from './use-lessons';

/**
 * Submit and approve, the steps without a dialog. Lives in the page: with "Waiting for review" on, the approved lesson
 * leaves the list before the answer is announced.
 */
export function useLessonSteps(): Pick<LessonControls, 'running' | 'onStep'> {
  const toast = useToast();
  const submit = useSubmitLesson();
  const review = useReviewLesson();

  const callbacks = (lesson: Lesson, done: string) => ({
    onSuccess: () => {
      toast.show({ tone: 'success', title: done });
      focusAfterStep(lesson.id);
    },
    onError: (error: unknown) =>
      toast.show({ tone: 'error', title: m.review.failed, description: refusalOf(error) ?? m.review.tryAgain }),
  });
  const onStep = (step: LessonStep, lesson: Lesson) => {
    if (step === 'submit') return submit.mutate(lesson.id, callbacks(lesson, m.review.submitted));
    const done = lesson.status === 'APPROVED' ? m.review.changeApproved : m.review.approved;
    return review.mutate({ lessonId: lesson.id, input: { decision: 'approve', expectedUpdatedAt: lesson.updatedAt } }, callbacks(lesson, done));
  };
  if (submit.isPending) return { onStep, running: { lessonId: submit.variables, step: 'submit' } };
  if (review.isPending) return { onStep, running: { lessonId: review.variables.lessonId, step: 'approve' } };
  return { onStep, running: null };
}
