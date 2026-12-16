import type { CreateLesson, Lesson } from '@innovo/contracts';
import { canSeeLessonChange, type LessonActor, type LessonReviewState } from '@innovo/domain';
import type { StoredLesson } from './ports';

/** What the review rules (packages/domain) need to know about a stored lesson. */
export function reviewStateOf(lesson: StoredLesson): LessonReviewState {
  const { change } = lesson;
  return {
    status: lesson.status,
    authorId: lesson.author.id,
    change: change === null ? null : { status: change.status, proposedById: change.proposedBy.id },
  };
}

/** The answer for one viewer: that a change is pending is open to everyone, its text only to its proposer and reviewers. */
export function viewLesson(stored: StoredLesson, viewer: LessonActor): Lesson {
  const { change, ...lesson } = stored;
  return {
    ...lesson,
    changePending: change !== null,
    pendingChange: canSeeLessonChange(reviewStateOf(stored), viewer) ? change : null,
  };
}

const TEXT_FIELDS = ['title', 'date', 'description', 'recommendation'] as const;

/** The text of a lesson or of a proposed change: every field, or only the ones a patch names. */
export function textOf(source: CreateLesson): CreateLesson;
export function textOf(source: CreateLesson, only: Partial<CreateLesson>): Partial<CreateLesson>;
export function textOf(source: CreateLesson, only?: Partial<CreateLesson>): Partial<CreateLesson> {
  const keys = TEXT_FIELDS.filter((key) => only === undefined || only[key] !== undefined);
  return Object.fromEntries(keys.map((key) => [key, source[key]]));
}
