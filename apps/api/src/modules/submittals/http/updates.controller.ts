import {
  dataChecksQueryFromParams,
  updatesQueryFromParams,
  type DataChecks,
  type DataChecksQuery,
  type ProjectUpdates,
  type UpdatesQuery,
} from '@innovo/contracts';
import { Controller, Get, Inject, Param, Query, UseInterceptors } from '@nestjs/common';
import { RequirePermission, ZodQuery } from '../../../common';
import { GetDataChecks, GetProjectUpdates } from '../application/project-updates';
import { SubmittalsErrorInterceptor } from './submittals-error.interceptor';

/** `/api/projects/:projectId/updates | data-checks`: what the Excel files changed, and what is wrong in them. */
@Controller('projects/:projectId')
@UseInterceptors(SubmittalsErrorInterceptor)
export class UpdatesController {
  constructor(
    @Inject(GetProjectUpdates) private readonly updates: GetProjectUpdates,
    @Inject(GetDataChecks) private readonly checks: GetDataChecks,
  ) {}

  @Get('updates')
  @RequirePermission('submittals:read')
  getUpdates(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery<UpdatesQuery>(updatesQueryFromParams)) query: UpdatesQuery,
  ): Promise<ProjectUpdates> {
    return this.updates.execute(projectId, query);
  }

  @Get('data-checks')
  @RequirePermission('submittals:read')
  getDataChecks(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery<DataChecksQuery>(dataChecksQueryFromParams)) query: DataChecksQuery,
  ): Promise<DataChecks> {
    return this.checks.execute(projectId, query);
  }
}
