import type { CreateIdeaComment, Idea, IdeaComment, IdeaCommentList } from '@innovo/contracts';
import { assertCanDeleteIdeaComment, type IdeaActor } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { IdeaCommentNotFoundError } from '../domain/errors';
import {
  IDEA_AUDIT,
  IDEA_COMMENT_REPOSITORY,
  IDEA_REPOSITORY,
  IDEA_UNIT_OF_WORK,
  type IdeaAuditTrail,
  type IdeaCommentRepository,
  type IdeaRepository,
  type IdeaUnitOfWork,
} from './ports';
import { requireIdea, requireIdeaForChange, toComment, toIdea } from './views';

/** PUT / DELETE /ideas/{ideaId}/vote: one vote per user, on or off. Repeating either changes nothing. */
@Injectable()
export class VoteForIdea {
  constructor(
    @Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository,
    @Inject(IDEA_UNIT_OF_WORK) private readonly unitOfWork: IdeaUnitOfWork,
  ) {}

  execute(ideaId: string, voted: boolean, actor: IdeaActor): Promise<Idea> {
    return this.unitOfWork.run(async () => {
      await requireIdeaForChange(this.ideas, ideaId, actor);
      await (voted ? this.ideas.addVote(ideaId, actor.id) : this.ideas.removeVote(ideaId, actor.id));
      return toIdea(await requireIdea(this.ideas, ideaId, actor), actor);
    });
  }
}

/** GET /ideas/{ideaId}/comments: a flat list, newest last. */
@Injectable()
export class ListIdeaComments {
  constructor(
    @Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository,
    @Inject(IDEA_COMMENT_REPOSITORY) private readonly comments: IdeaCommentRepository,
  ) {}

  async execute(ideaId: string, actor: IdeaActor): Promise<IdeaCommentList> {
    await requireIdea(this.ideas, ideaId, actor);
    return { items: (await this.comments.listOf(ideaId)).map((c) => toComment(c, actor)) };
  }
}

/** POST /ideas/{ideaId}/comments. */
@Injectable()
export class AddIdeaComment {
  constructor(
    @Inject(IDEA_REPOSITORY) private readonly ideas: IdeaRepository,
    @Inject(IDEA_COMMENT_REPOSITORY) private readonly comments: IdeaCommentRepository,
    @Inject(IDEA_UNIT_OF_WORK) private readonly unitOfWork: IdeaUnitOfWork,
  ) {}

  execute(ideaId: string, input: CreateIdeaComment, actor: IdeaActor): Promise<IdeaComment> {
    return this.unitOfWork.run(async () => {
      await requireIdeaForChange(this.ideas, ideaId, actor);
      return toComment(await this.comments.create(ideaId, input.text, actor.id), actor);
    });
  }
}

/** DELETE /ideas/{ideaId}/comments/{commentId}: its author or an admin. Audited with the text. */
@Injectable()
export class DeleteIdeaComment {
  constructor(
    @Inject(IDEA_COMMENT_REPOSITORY) private readonly comments: IdeaCommentRepository,
    @Inject(IDEA_AUDIT) private readonly audit: IdeaAuditTrail,
    @Inject(IDEA_UNIT_OF_WORK) private readonly unitOfWork: IdeaUnitOfWork,
  ) {}

  execute(ideaId: string, commentId: string, actor: IdeaActor): Promise<void> {
    return this.unitOfWork.run(async () => {
      const comment = await this.comments.find(ideaId, commentId);
      if (comment === null) throw new IdeaCommentNotFoundError(commentId);
      assertCanDeleteIdeaComment(comment.author.id, actor);
      if (!(await this.comments.remove(commentId))) throw new IdeaCommentNotFoundError(commentId);
      await this.audit.record({
        actorId: actor.id,
        action: 'idea.comment_deleted',
        entityType: 'idea_comment',
        entityId: commentId,
        before: { ideaId, text: comment.text, authorId: comment.author.id },
        after: null,
      });
    });
  }
}
