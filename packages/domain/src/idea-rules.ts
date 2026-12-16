import { DomainError } from './errors';

/**
 * Who may change what on the Ideas board (ADR-0021, owner decision 14 Dec 2026). An idea belongs to its author while it
 * is NEW: only the author edits it, and may delete it. As soon as a reviewer (`ideas:review`, admins) has moved the status
 * the text is locked; a reviewer sets the status and deletes any idea. A comment is deleted by its author or a
 * reviewer. Used by the API and the mock API.
 */
export const IDEA_WORKFLOW = ['NEW', 'UNDER_REVIEW', 'ACCEPTED', 'DONE', 'REJECTED'] as const;
export type IdeaWorkflowStatus = (typeof IDEA_WORKFLOW)[number];

export const INITIAL_IDEA_STATUS: IdeaWorkflowStatus = 'NEW';

/** What the rules need to know about an idea. */
export interface IdeaState {
  readonly status: IdeaWorkflowStatus;
  readonly authorId: string;
}

/** The signed-in user: `canWrite` is the `ideas:write` permission (not viewers), `canReview` is `ideas:review` (admins). */
export interface IdeaActor {
  readonly id: string;
  readonly canWrite: boolean;
  readonly canReview: boolean;
}

/** The idea has left NEW: its text is fixed and only a reviewer may delete it. HTTP 409. */
export class IdeaLockedError extends DomainError {
  readonly code = 'IDEA_LOCKED';

  constructor(message: string) {
    super(message);
    this.name = 'IdeaLockedError';
  }
}

/** The action belongs to the author (or to a reviewer). HTTP 403. */
export class IdeaNotYoursError extends DomainError {
  readonly code = 'IDEA_NOT_YOURS';

  constructor(message: string) {
    super(message);
    this.name = 'IdeaNotYoursError';
  }
}

/** Why an action is refused, or null when it is allowed. */
type Refusal = IdeaLockedError | IdeaNotYoursError | null;

const isAuthor = (authorId: string, actor: IdeaActor): boolean => actor.canWrite && authorId === actor.id;

function editRefusal(idea: IdeaState, actor: IdeaActor): Refusal {
  if (!isAuthor(idea.authorId, actor)) return new IdeaNotYoursError('Only the author can edit this idea.');
  return idea.status === INITIAL_IDEA_STATUS ? null : new IdeaLockedError('This idea is being handled and can no longer be edited.');
}

/** Reviewers delete any idea; an author deletes their own while it is NEW. */
function deleteRefusal(idea: IdeaState, actor: IdeaActor): Refusal {
  if (actor.canReview) return null;
  if (!isAuthor(idea.authorId, actor)) return new IdeaNotYoursError('Only the author or an administrator can delete this idea.');
  return idea.status === INITIAL_IDEA_STATUS
    ? null
    : new IdeaLockedError('This idea is being handled. Only an administrator can delete it now.');
}

function reviewRefusal(_idea: IdeaState, actor: IdeaActor): Refusal {
  return actor.canReview ? null : new IdeaNotYoursError('Only an administrator can set the status of an idea.');
}

const RULES = { edit: editRefusal, delete: deleteRefusal, review: reviewRefusal } as const;

export type IdeaAction = keyof typeof RULES;

/** Throws the typed refusal when `actor` may not do `action` on the idea. */
export function assertIdeaAction(action: IdeaAction, idea: IdeaState, actor: IdeaActor): void {
  const refusal = RULES[action](idea, actor);
  if (refusal !== null) throw refusal;
}

/** Whether `actor` may do `action` now (the UI shows only these buttons). */
export function canDoIdeaAction(action: IdeaAction, idea: IdeaState, actor: IdeaActor): boolean {
  return RULES[action](idea, actor) === null;
}

export function canDeleteIdeaComment(authorId: string, actor: IdeaActor): boolean {
  return actor.canReview || isAuthor(authorId, actor);
}

/** Throws when `actor` is neither the author of the comment nor a reviewer. */
export function assertCanDeleteIdeaComment(authorId: string, actor: IdeaActor): void {
  if (!canDeleteIdeaComment(authorId, actor))
    throw new IdeaNotYoursError('Only the author or an administrator can delete this comment.');
}

/** The note kept with a status change: trimmed; a change without a note clears the previous one. */
export function ideaStatusNote(note: string | null | undefined): string | null {
  const text = note?.trim() ?? '';
  return text === '' ? null : text;
}
