import type { Idea, IdeaComment } from '@innovo/contracts';
import { canDeleteIdeaComment, canDoIdeaAction, type IdeaActor, type IdeaState } from '@innovo/domain';
import { IdeaNotFoundError } from '../domain/errors';
import type { IdeaCommentRecord, IdeaRecord, IdeaRepository } from './ports';

export const stateOf = (idea: IdeaRecord): IdeaState => ({ status: idea.status, authorId: idea.author.id });

/** The idea as `actor` sees it: the stored values plus what this user may do now. */
export const toIdea = (idea: IdeaRecord, actor: IdeaActor): Idea => ({
  ...idea,
  canEdit: canDoIdeaAction('edit', stateOf(idea), actor),
  canDelete: canDoIdeaAction('delete', stateOf(idea), actor),
});

export const toComment = (comment: IdeaCommentRecord, actor: IdeaActor): IdeaComment => ({
  ...comment,
  canDelete: canDeleteIdeaComment(comment.author.id, actor),
});

/** The idea, or IDEA_NOT_FOUND. */
export async function requireIdea(ideas: IdeaRepository, ideaId: string, actor: IdeaActor): Promise<IdeaRecord> {
  const found = await ideas.find(ideaId, actor.id);
  if (found === null) throw new IdeaNotFoundError(ideaId);
  return found;
}

/** As `requireIdea`, locked for the rest of the unit of work (a status change cannot slip under an edit). */
export async function requireIdeaForChange(ideas: IdeaRepository, ideaId: string, actor: IdeaActor): Promise<IdeaRecord> {
  const found = await ideas.findForChange(ideaId, actor.id);
  if (found === null) throw new IdeaNotFoundError(ideaId);
  return found;
}
