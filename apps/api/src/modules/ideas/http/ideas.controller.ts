import {
  CreateIdeaSchema,
  SetIdeaStatusSchema,
  UpdateIdeaSchema,
  ideaQueryFromParams,
  type CreateIdea,
  type Idea,
  type IdeaListQuery,
  type IdeaPage,
  type SetIdeaStatus,
  type UpdateIdea,
} from '@innovo/contracts';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { ChangeIdea, DeleteIdea, GetIdea, ListIdeas, PostIdea, ReviewIdea } from '../application/idea-use-cases';
import { ideaActorOf } from './idea-actor';

/**
 * The Ideas board, company-wide (ADR-0021): no `:projectId`, so the guard applies no project scope. Everyone with
 * `projects:read` reads; `ideas:write` posts; whose idea it is and its status are checked by the idea rules.
 */
@Controller('ideas')
export class IdeasController {
  constructor(
    @Inject(ListIdeas) private readonly ideas: ListIdeas,
    @Inject(GetIdea) private readonly one: GetIdea,
    @Inject(PostIdea) private readonly add: PostIdea,
    @Inject(ChangeIdea) private readonly change: ChangeIdea,
    @Inject(ReviewIdea) private readonly review: ReviewIdea,
    @Inject(DeleteIdea) private readonly remove: DeleteIdea,
  ) {}

  @Get()
  @RequirePermission('projects:read')
  list(
    @Auth() auth: RequestAuth,
    @Query(new ZodQuery<IdeaListQuery>(ideaQueryFromParams)) query: IdeaListQuery,
  ): Promise<IdeaPage> {
    return this.ideas.execute(query, ideaActorOf(auth));
  }

  @Post()
  @RequirePermission('ideas:write')
  post(@Auth() auth: RequestAuth, @Body(new ZodBody(CreateIdeaSchema)) body: CreateIdea): Promise<Idea> {
    return this.add.execute(body, ideaActorOf(auth));
  }

  @Get(':ideaId')
  @RequirePermission('projects:read')
  get(@Auth() auth: RequestAuth, @Param('ideaId') ideaId: string): Promise<Idea> {
    return this.one.execute(ideaId, ideaActorOf(auth));
  }

  @Patch(':ideaId')
  @RequirePermission('ideas:write')
  patch(
    @Auth() auth: RequestAuth,
    @Param('ideaId') ideaId: string,
    @Body(new ZodBody(UpdateIdeaSchema)) body: UpdateIdea,
  ): Promise<Idea> {
    return this.change.execute(ideaId, body, ideaActorOf(auth));
  }

  @Delete(':ideaId')
  @HttpCode(204)
  @RequirePermission('ideas:write')
  async delete(@Auth() auth: RequestAuth, @Param('ideaId') ideaId: string): Promise<void> {
    await this.remove.execute(ideaId, ideaActorOf(auth));
  }

  @Put(':ideaId/status')
  @RequirePermission('ideas:review')
  setStatus(
    @Auth() auth: RequestAuth,
    @Param('ideaId') ideaId: string,
    @Body(new ZodBody(SetIdeaStatusSchema)) body: SetIdeaStatus,
  ): Promise<Idea> {
    return this.review.execute(ideaId, body, ideaActorOf(auth));
  }
}
