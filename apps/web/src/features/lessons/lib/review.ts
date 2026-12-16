import type { Lesson } from '@innovo/contracts';
import type { LessonActor, LessonReviewState } from '@innovo/domain';

/** The signed-in user on the lessons page: who they are, whether they write, whether they review (ADR-0022). */
export interface LessonViewer extends LessonActor {
  readonly canWrite: boolean;
}

/**
 * What the shared review rules need to know. A proposed change by somebody else arrives without its text and proposer
 * (`changePending` only), so it counts as one that is not the viewer's.
 */
export function reviewStateOf(lesson: Lesson): LessonReviewState {
  const { pendingChange: own, changePending } = lesson;
  const hidden = changePending ? ({ status: 'IN_REVIEW', proposedById: '' } as const) : null;
  return {
    status: lesson.status,
    authorId: lesson.author.id,
    change: own === null ? hidden : { status: own.status, proposedById: own.proposedBy.id },
  };
}

const TEXT_FIELDS = ['title', 'date', 'description', 'recommendation'] as const;
export type LessonTextField = (typeof TEXT_FIELDS)[number];

export interface FieldChange {
  readonly field: LessonTextField;
  readonly from: string;
  readonly to: string;
}

type LessonText = Pick<Lesson, LessonTextField>;

/** The fields a proposed change really changes, with the approved and the proposed text. */
export function changedFields(approved: LessonText, proposed: LessonText): FieldChange[] {
  return TEXT_FIELDS.filter((field) => approved[field] !== proposed[field]).map((field) => ({
    field,
    from: approved[field],
    to: proposed[field],
  }));
}

/**
 * Keyboard focus after a review step: its button is gone, and with "Waiting for review" on the row leaves the list too.
 * Then the filter button takes the focus, otherwise the lesson's own row.
 */
export function focusAfterStep(lessonId: string): void {
  const filter = document.querySelector<HTMLButtonElement>('[data-lesson-waiting][aria-pressed="true"]');
  const row = document.querySelector<HTMLButtonElement>(`[data-lesson-toggle="${CSS.escape(lessonId)}"]`);
  (filter ?? row)?.focus();
}
