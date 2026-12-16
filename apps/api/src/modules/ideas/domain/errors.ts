import { DomainError } from '@innovo/domain';

/** No such idea (also: an id that is not an id at all). */
export class IdeaNotFoundError extends DomainError {
  readonly code = 'IDEA_NOT_FOUND';

  constructor(readonly ideaId: string) {
    super(`Idea "${ideaId}" was not found`);
    this.name = 'IdeaNotFoundError';
  }
}

/** No such comment on this idea. */
export class IdeaCommentNotFoundError extends DomainError {
  readonly code = 'IDEA_COMMENT_NOT_FOUND';

  constructor(readonly commentId: string) {
    super(`Comment "${commentId}" was not found`);
    this.name = 'IdeaCommentNotFoundError';
  }
}
