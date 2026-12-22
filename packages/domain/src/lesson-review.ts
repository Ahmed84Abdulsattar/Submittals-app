import { DomainError } from './errors';

/**
 * Management review of lessons learned (ADR-0022, owner decision 14 Dec 2026). A lesson is written as a DRAFT (only its
 * author sees it), submitted (IN_REVIEW: author and reviewers see it), then a reviewer (`lessons:approve`) approves it
 * (APPROVED: everyone sees it, locked) or returns it with a note (CHANGES_REQUESTED: the author edits and resubmits).
 * An approved lesson is never edited directly: a proposed change is kept beside the approved text and reviewed the
 * same way (approve replaces the text; return keeps it with a note). Used by the API.
 */
export const LESSON_STATUSES = ['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED'] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

/** The state of a proposed change to an approved lesson. */
export const LESSON_CHANGE_STATUSES = ['IN_REVIEW', 'CHANGES_REQUESTED'] as const;
export type LessonChangeStatus = (typeof LESSON_CHANGE_STATUSES)[number];

export const INITIAL_LESSON_STATUS: LessonStatus = 'DRAFT';

/** The written fields of a lesson: what its author edits and what a proposed change to an approved lesson replaces. */
export const LESSON_TEXT_FIELDS = ['title', 'date', 'description', 'recommendation'] as const;
export type LessonTextField = (typeof LESSON_TEXT_FIELDS)[number];

/** What the review rules need to know about a lesson. */
export interface LessonReviewState {
  readonly status: LessonStatus;
  readonly authorId: string;
  /** The pending change of an approved lesson, null when there is none. */
  readonly change: { readonly status: LessonChangeStatus; readonly proposedById: string } | null;
}

/** The signed-in user: `canApprove` is the `lessons:approve` permission (admins). */
export interface LessonActor {
  readonly id: string;
  readonly canApprove: boolean;
}

export type LessonReviewDecision = 'approve' | 'return';

/** A review action that the lesson's state does not allow (e.g. editing an approved lesson). HTTP 409. */
export class LessonReviewError extends DomainError {
  readonly code = 'LESSON_REVIEW_STATE';

  constructor(message: string) {
    super(message);
    this.name = 'LessonReviewError';
  }
}

/** The action belongs to the lesson's author (or the change's proposer). HTTP 403. */
export class LessonNotYoursError extends DomainError {
  readonly code = 'LESSON_NOT_YOURS';

  constructor(message: string) {
    super(message);
    this.name = 'LessonNotYoursError';
  }
}

/** A return without a note: the author must be told what to change. HTTP 400. */
export class LessonReviewNoteRequiredError extends DomainError {
  readonly code = 'LESSON_REVIEW_NOTE_REQUIRED';

  constructor() {
    super('Write a note that tells the author what to change.');
    this.name = 'LessonReviewNoteRequiredError';
  }
}

/** Why an action is refused, or null when it is allowed. */
type Refusal = LessonReviewError | LessonNotYoursError | null;

const state = (message: string): Refusal => new LessonReviewError(message);
const notYours = (message: string): Refusal => new LessonNotYoursError(message);
const isAuthor = (s: LessonReviewState, actor: LessonActor): boolean => s.authorId === actor.id;

/** Approved lessons are open to everyone; a draft only to its author; a submitted or returned one also to reviewers. */
export function canSeeLesson(s: LessonReviewState, viewer: LessonActor): boolean {
  if (s.status === 'APPROVED' || isAuthor(s, viewer)) return true;
  return viewer.canApprove && s.status !== 'DRAFT';
}

/** The text of a pending change: its proposer and reviewers only (everyone else reads the approved text). */
export function canSeeLessonChange(s: LessonReviewState, viewer: LessonActor): boolean {
  return s.change !== null && (s.change.proposedById === viewer.id || viewer.canApprove);
}

/** Waiting for a reviewer: a submitted lesson, or a submitted change of an approved one. */
export function isWaitingForReview(s: Pick<LessonReviewState, 'status' | 'change'>): boolean {
  return s.status === 'IN_REVIEW' || s.change?.status === 'IN_REVIEW';
}

function editRefusal(s: LessonReviewState, actor: LessonActor): Refusal {
  if (s.status === 'APPROVED') return state('An approved lesson is locked. Propose a change instead.');
  if (s.status === 'IN_REVIEW') return state('This lesson is waiting for review and cannot be edited now.');
  return isAuthor(s, actor) ? null : notYours('Only the author can edit this lesson.');
}

function submitRefusal(s: LessonReviewState, actor: LessonActor): Refusal {
  if (s.status !== 'DRAFT' && s.status !== 'CHANGES_REQUESTED')
    return state('Only a draft or a returned lesson can be submitted for review.');
  return isAuthor(s, actor) ? null : notYours('Only the author can submit this lesson.');
}

function reviewRefusal(s: LessonReviewState, actor: LessonActor): Refusal {
  if (!actor.canApprove) return notYours('Only a reviewer can approve or return a lesson.');
  return isWaitingForReview(s) ? null : state('Nothing on this lesson is waiting for review.');
}

function proposeRefusal(s: LessonReviewState, actor: LessonActor): Refusal {
  if (s.status !== 'APPROVED') return state('Only an approved lesson takes a proposed change. Edit the lesson instead.');
  if (s.change !== null && s.change.proposedById !== actor.id)
    return state('A change to this lesson by someone else is already waiting for review.');
  return null;
}

function withdrawRefusal(s: LessonReviewState, actor: LessonActor): Refusal {
  if (s.change === null) return state('This lesson has no proposed change.');
  return s.change.proposedById === actor.id || actor.canApprove
    ? null
    : notYours('Only the person who proposed the change can withdraw it.');
}

/**
 * Admins delete any lesson; an author deletes their own lesson only while it is a draft or returned to them (owner rule
 * 21 Dec 2026): once in review or approved, only an admin may.
 */
function deleteRefusal(s: LessonReviewState, actor: LessonActor): Refusal {
  if (actor.canApprove) return null;
  if (!isAuthor(s, actor)) return notYours('Only the author or an admin can delete this lesson.');
  return s.status === 'DRAFT' || s.status === 'CHANGES_REQUESTED'
    ? null
    : state('Only an admin can delete a lesson that is in review or approved.');
}

const RULES = {
  edit: editRefusal,
  submit: submitRefusal,
  review: reviewRefusal,
  proposeChange: proposeRefusal,
  withdrawChange: withdrawRefusal,
  delete: deleteRefusal,
} as const;

export type LessonAction = keyof typeof RULES;

/** Throws the typed refusal when `actor` may not do `action` on the lesson. */
export function assertLessonAction(action: LessonAction, s: LessonReviewState, actor: LessonActor): void {
  const refusal = RULES[action](s, actor);
  if (refusal !== null) throw refusal;
}

/** Every action and whether `viewer` may do it now (the UI shows only these buttons). */
export function lessonActions(s: LessonReviewState, viewer: LessonActor): Readonly<Record<LessonAction, boolean>> {
  const entries = (Object.keys(RULES) as LessonAction[]).map((action) => [action, RULES[action](s, viewer) === null]);
  return Object.fromEntries(entries) as Record<LessonAction, boolean>;
}

/** The outcome of a review: of the lesson itself, or of the pending change of an approved lesson. */
export type LessonReviewOutcome =
  | { readonly target: 'lesson'; readonly status: 'APPROVED' | 'CHANGES_REQUESTED' }
  | { readonly target: 'change'; readonly result: 'applied' | 'CHANGES_REQUESTED' };

/** Approve or return what is waiting; a return needs a note. Throws when the actor or the state does not allow it. */
export function reviewLesson(
  s: LessonReviewState,
  actor: LessonActor,
  decision: LessonReviewDecision,
  note?: string,
): LessonReviewOutcome {
  assertLessonAction('review', s, actor);
  if (decision === 'return' && (note ?? '').trim() === '') throw new LessonReviewNoteRequiredError();
  if (s.status === 'IN_REVIEW')
    return { target: 'lesson', status: decision === 'approve' ? 'APPROVED' : 'CHANGES_REQUESTED' };
  return { target: 'change', result: decision === 'approve' ? 'applied' : 'CHANGES_REQUESTED' };
}
