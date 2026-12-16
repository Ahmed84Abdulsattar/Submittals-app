import {
  CreateIdeaCommentSchema,
  type CreateIdeaComment,
  type Idea,
  type IdeaComment,
  type IdeaCommentList,
} from '@innovo/contracts';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Put } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, type RequestAuth } from '../../../common';
import { AddIdeaComment, DeleteIdeaComment, ListIdeaComments, VoteForIdea } from '../application/idea-participation';
import { ideaActorOf } from './idea-actor';

/** Votes and comments of one idea (ADR-0021). */
@Controller('ideas/:ideaId')
export class IdeaParticipationController {
  constructor(
    @Inject(VoteForIdea) private readonly vote: VoteForIdea,
    @Inject(ListIdeaComments) private readonly comments: ListIdeaComments,
    @Inject(AddIdeaComment) private readonly add: AddIdeaComment,
    @Inject(DeleteIdeaComment) private readonly remove: DeleteIdeaComment,
  ) {}

  @Put('vote')
  @RequirePermission('ideas:write')
  putVote(@Auth() auth: RequestAuth, @Param('ideaId') ideaId: string): Promise<Idea> {
    return this.vote.execute(ideaId, true, ideaActorOf(auth));
  }

  @Delete('vote')
  @RequirePermission('ideas:write')
  deleteVote(@Auth() auth: RequestAuth, @Param('ideaId') ideaId: string): Promise<Idea> {
    return this.vote.execute(ideaId, false, ideaActorOf(auth));
  }

  @Get('comments')
  @RequirePermission('projects:read')
  list(@Auth() auth: RequestAuth, @Param('ideaId') ideaId: string): Promise<IdeaCommentList> {
    return this.comments.execute(ideaId, ideaActorOf(auth));
  }

  @Post('comments')
  @RequirePermission('ideas:write')
  post(
    @Auth() auth: RequestAuth,
    @Param('ideaId') ideaId: string,
    @Body(new ZodBody(CreateIdeaCommentSchema)) body: CreateIdeaComment,
  ): Promise<IdeaComment> {
    return this.add.execute(ideaId, body, ideaActorOf(auth));
  }

  @Delete('comments/:commentId')
  @HttpCode(204)
  @RequirePermission('ideas:write')
  async delete(
    @Auth() auth: RequestAuth,
    @Param('ideaId') ideaId: string,
    @Param('commentId') commentId: string,
  ): Promise<void> {
    await this.remove.execute(ideaId, commentId, ideaActorOf(auth));
  }
}
