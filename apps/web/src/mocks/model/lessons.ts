import type { CreateLesson, Lesson, LessonChange, LessonListQuery, ReviewLesson } from '@innovo/contracts';
import {
  assertLessonAction,
  canSeeLesson,
  canSeeLessonChange,
  isWaitingForReview,
  reviewLesson,
  type LessonAction,
  type LessonActor,
  type LessonReviewState,
} from '@innovo/domain';
import { can, userRef } from '../auth';
import type { HandlerContext } from '../context';
import { notFound } from '../problem';
import type { StoredUser } from '../stored';

/** The management review of lessons in the mock API (ADR-0022): the rules of packages/domain on the stored lessons. */

export const actorOf = (user: StoredUser): LessonActor => ({ id: user.id, canApprove: can(user, 'lessons:approve') });

/** Stored lessons carry the whole proposed change. */
function stateOf(lesson: Lesson): LessonReviewState {
  const change = lesson.pendingChange;
  return {
    status: lesson.status,
    authorId: lesson.author.id,
    change: change === null ? null : { status: change.status, proposedById: change.proposedBy.id },
  };
}

/** The answer for one viewer: the text of a proposed change only for its proposer and reviewers. */
export const viewLesson = (lesson: Lesson, viewer: LessonActor): Lesson => ({
  ...lesson,
  pendingChange: canSeeLessonChange(stateOf(lesson), viewer) ? lesson.pendingChange : null,
});

/** `review=waiting`, for others than reviewers only their own proposals (as the API: a proposal's state is not public). */
function isWaitingFor(lesson: Lesson, viewer: LessonActor): boolean {
  const state = stateOf(lesson);
  return isWaitingForReview(state) && (state.change === null || canSeeLessonChange(state, viewer));
}

/** The lessons the viewer may see, for the list (before its other filters, so count and paging are right). */
export function lessonsFor(
  lessons: readonly Lesson[],
  viewer: LessonActor,
  review: LessonListQuery['review'],
): Lesson[] {
  return lessons
    .filter((l) => canSeeLesson(stateOf(l), viewer) && (review === undefined || isWaitingFor(l, viewer)))
    .map((l) => viewLesson(l, viewer));
}

/** A lesson as the viewer may see it, else 404. */
export async function visibleLesson(ctx: HandlerContext, lessonId: string, viewer: LessonActor): Promise<Lesson> {
  const found = (await ctx.db.lessons()).find((l) => l.id === lessonId);
  if (found === undefined || !canSeeLesson(stateOf(found), viewer)) throw notFound(`Lesson "${lessonId}"`);
  return found;
}

/** Reads the lesson for an action: 404 when not visible, then the domain's refusal. */
export async function lessonFor(
  ctx: HandlerContext,
  lessonId: string,
  action: LessonAction,
  viewer: LessonActor,
): Promise<Lesson> {
  const lesson = await visibleLesson(ctx, lessonId, viewer);
  assertLessonAction(action, stateOf(lesson), viewer);
  return lesson;
}

/** `updatedAt` is the version a reviewer names: it moves on every write, also when the clock stands still (tests). */
const nextVersion = (current: Lesson, now: string): string =>
  new Date(Math.max(Date.parse(now), Date.parse(current.updatedAt) + 1)).toISOString();

export async function saveLesson(ctx: HandlerContext, current: Lesson, patch: Partial<Lesson>): Promise<Lesson> {
  const next: Lesson = { ...current, ...patch, updatedAt: nextVersion(current, ctx.nowIso()) };
  await ctx.db.saveLessons((await ctx.db.lessons()).map((l) => (l.id === next.id ? next : l)));
  return next;
}

export const textOf = ({ title, date, description, recommendation }: CreateLesson): CreateLesson => ({
  title,
  date,
  description,
  recommendation,
});

export const proposedChange = (text: CreateLesson, user: StoredUser, now: string): LessonChange => ({
  ...text,
  status: 'IN_REVIEW',
  proposedBy: userRef(user),
  proposedAt: now,
  reviewNote: null,
});

/** What an admin's decision changes: the lesson's status, or its text / proposed change when a change was waiting. */
export function decided(lesson: Lesson, input: ReviewLesson, user: StoredUser, now: string): Partial<Lesson> {
  const outcome = reviewLesson(stateOf(lesson), actorOf(user), input.decision, input.note);
  const reviewed = { reviewedBy: userRef(user), reviewedAt: now };
  const note = input.note ?? null;
  if (outcome.target === 'lesson')
    return { ...reviewed, status: outcome.status, reviewNote: outcome.status === 'APPROVED' ? null : note };
  const change = lesson.pendingChange;
  if (change === null) return {};
  if (outcome.result === 'applied')
    return { ...reviewed, ...textOf(change), changePending: false, pendingChange: null };
  return { pendingChange: { ...change, status: outcome.result, reviewNote: note } };
}
