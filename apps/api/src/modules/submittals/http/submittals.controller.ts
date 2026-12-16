import {
  CreateCommentSchema,
  CreateCorrectionSchema,
  submittalQueryFromParams,
  type CreateComment,
  type CreateCorrection,
  type Correction,
  type CorrectionPage,
  type RevisionHistory,
  type Submittal,
  type SubmittalComment,
  type SubmittalCommentPage,
  type SubmittalHistory,
  type SubmittalListQuery,
  type SubmittalPage,
} from '@innovo/contracts';
import { Body, Controller, Get, Inject, Param, Post, Query, UseInterceptors } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { AddComment, ListComments } from '../application/comments';
import { CreateCorrectionUseCase } from '../application/create-correction';
import { ListRowCorrections } from '../application/list-corrections';
import { GetRevisionHistory, GetSubmittal, ListSubmittals } from '../application/register-queries';
import { GetSubmittalHistory } from '../application/submittal-history';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

/** `/api/projects/:projectId/submittals`: the register, one row, its history, comments and corrections. Thin. */
@Controller('projects/:projectId/submittals')
@UseInterceptors(SubmittalsErrorInterceptor)
export class SubmittalsController {
  constructor(
    @Inject(ListSubmittals) private readonly list: ListSubmittals,
    @Inject(GetSubmittal) private readonly get: GetSubmittal,
    @Inject(GetRevisionHistory) private readonly revisions: GetRevisionHistory,
    @Inject(GetSubmittalHistory) private readonly history: GetSubmittalHistory,
    @Inject(ListComments) private readonly comments: ListComments,
    @Inject(AddComment) private readonly addComment: AddComment,
    @Inject(ListRowCorrections) private readonly rowCorrections: ListRowCorrections,
    @Inject(CreateCorrectionUseCase) private readonly correct: CreateCorrectionUseCase,
  ) {}

  @Get()
  @RequirePermission('submittals:read')
  listSubmittals(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(submittalQueryFromParams)) query: SubmittalListQuery,
  ): Promise<SubmittalPage> {
    return this.list.execute(projectId, query);
  }

  @Get(':submittalId')
  @RequirePermission('submittals:read')
  getSubmittal(
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
  ): Promise<Submittal> {
    return this.get.execute(projectId, submittalId);
  }

  @Get(':submittalId/revisions')
  @RequirePermission('submittals:read')
  getRevisions(
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
  ): Promise<RevisionHistory> {
    return this.revisions.execute(projectId, submittalId);
  }

  @Get(':submittalId/history')
  @RequirePermission('submittals:read')
  getHistory(
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
  ): Promise<SubmittalHistory> {
    return this.history.execute(projectId, submittalId);
  }

  @Get(':submittalId/comments')
  @RequirePermission('comments:read')
  listComments(
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
  ): Promise<SubmittalCommentPage> {
    return this.comments.execute(projectId, submittalId);
  }

  @Post(':submittalId/comments')
  @RequirePermission('comments:write')
  createComment(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
    @Body(new ZodBody(CreateCommentSchema)) body: CreateComment,
  ): Promise<SubmittalComment> {
    return this.addComment.execute(projectId, submittalId, auth.user.id, body);
  }

  @Get(':submittalId/corrections')
  @RequirePermission('submittals:read')
  listRowCorrections(
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
  ): Promise<CorrectionPage> {
    return this.rowCorrections.execute(projectId, submittalId);
  }

  @Post(':submittalId/corrections')
  @RequirePermission('submittal:correct')
  createCorrection(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('submittalId') submittalId: string,
    @Body(new ZodBody(CreateCorrectionSchema)) body: CreateCorrection,
  ): Promise<Correction> {
    return this.correct.execute({ projectId, submittalId, userId: auth.user.id, body });
  }
}
