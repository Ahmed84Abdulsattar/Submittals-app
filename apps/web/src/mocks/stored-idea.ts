import { IdeaCommentSchema, IdeaSchema, type Idea, type IdeaComment } from '@innovo/contracts';
import { canDeleteIdeaComment, canDoIdeaAction, type IdeaActor } from '@innovo/domain';
import { z } from 'zod';
import { can } from './auth';
import type { StoredUser } from './stored';

/**
 * An idea as stored: the contract without what depends on the reader (`votedByMe`, `canEdit`, `canDelete`) or is counted
 * (votes, comments). `voterIds` holds one entry per user who voted.
 */
export const StoredIdeaSchema = IdeaSchema.omit({
  voteCount: true,
  commentCount: true,
  votedByMe: true,
  canEdit: true,
  canDelete: true,
}).extend({ voterIds: z.array(z.string()) });
export type StoredIdea = z.infer<typeof StoredIdeaSchema>;

export const StoredIdeaCommentSchema = IdeaCommentSchema.omit({ canDelete: true });
export type StoredIdeaComment = z.infer<typeof StoredIdeaCommentSchema>;

/** The caller as the idea rules see them. */
export const ideaActorOf = (user: StoredUser): IdeaActor => ({
  id: user.id,
  canWrite: can(user, 'ideas:write'),
  canReview: can(user, 'ideas:review'),
});

export const ideaStateOf = (idea: StoredIdea) => ({ status: idea.status, authorId: idea.author.id });

/** The idea as the API answers it to this caller. */
export function ideaView(idea: StoredIdea, comments: readonly StoredIdeaComment[], actor: IdeaActor): Idea {
  const { voterIds, ...stored } = idea;
  return {
    ...stored,
    voteCount: voterIds.length,
    commentCount: comments.filter((c) => c.ideaId === idea.id).length,
    votedByMe: voterIds.includes(actor.id),
    canEdit: canDoIdeaAction('edit', ideaStateOf(idea), actor),
    canDelete: canDoIdeaAction('delete', ideaStateOf(idea), actor),
  };
}

export const ideaCommentView = (comment: StoredIdeaComment, actor: IdeaActor): IdeaComment => ({
  ...comment,
  canDelete: canDeleteIdeaComment(comment.author.id, actor),
});
