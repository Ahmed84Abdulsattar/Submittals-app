import {
  ResolveCorrectionSchema,
  WithdrawCorrectionSchema,
  correctionQueryFromParams,
  type Correction,
  type CorrectionListQuery,
  type CorrectionPage,
  type ResolveCorrection,
  type WithdrawCorrection,
} from '@innovo/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  Auth,
  RequirePermission,
  ZodBody,
  ZodQuery,
  forbidden,
  type RequestAuth,
} from '../../../common';
import { CorrectionDecisions } from '../application/decide-correction';
import { ListCorrections } from '../application/list-corrections';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

/** `/api/projects/:projectId/corrections`: the audit trail, the conflict review list and the Technical Manager's decisions. */
@Controller('projects/:projectId/corrections')
@UseInterceptors(SubmittalsErrorInterceptor)
export class CorrectionsController {
  constructor(
    @Inject(ListCorrections) private readonly list: ListCorrections,
    @Inject(CorrectionDecisions) private readonly decisions: CorrectionDecisions,
  ) {}

  /** The audit trail is readable by everyone with access; the conflict review list (`?status=CONFLICT`) is the Technical Manager's. */
  @Get()
  @RequirePermission('submittals:read')
  listCorrections(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(correctionQueryFromParams)) query: CorrectionListQuery,
  ): Promise<CorrectionPage> {
    if (query.status?.includes('CONFLICT') === true && !auth.permissions.includes('submittal:correct'))
      throw forbidden('The conflict review list is for the Technical Manager.');
    return this.list.execute(projectId, query);
  }

  @Post(':correctionId/withdraw')
  @HttpCode(200)
  @RequirePermission('submittal:correct')
  withdraw(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('correctionId') correctionId: string,
    @Body(new ZodBody(WithdrawCorrectionSchema)) body: WithdrawCorrection,
  ): Promise<Correction> {
    return this.decisions.withdraw({ projectId, correctionId, userId: auth.user.id }, body);
  }

  @Post(':correctionId/resolve')
  @HttpCode(200)
  @RequirePermission('submittal:correct')
  resolve(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('correctionId') correctionId: string,
    @Body(new ZodBody(ResolveCorrectionSchema)) body: ResolveCorrection,
  ): Promise<Correction> {
    return this.decisions.resolve({ projectId, correctionId, userId: auth.user.id }, body);
  }
}
