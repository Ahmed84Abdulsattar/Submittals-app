import { Controller, Get, HttpCode, Inject, Param, Post, UseInterceptors } from '@nestjs/common';
import type { SourceFileList, SyncRun } from '@innovo/contracts';
import { Auth, RequirePermission, type RequestAuth } from '../../../common';
import { DecideRun } from '../application/decide-run.use-case';
import { SyncQueries } from '../application/sync-queries.use-case';
import { ImportingErrorInterceptor } from './importing-error.interceptor';
import { actorOf } from './request-actor';

/**
 * The sync status of a project and its decisions: source files, one run (polled after an upload), confirm / reject of a
 * held run. Thin: validate, call, map.
 */
@Controller()
@UseInterceptors(ImportingErrorInterceptor)
export class SyncController {
  constructor(
    @Inject(SyncQueries) private readonly queries: SyncQueries,
    @Inject(DecideRun) private readonly decide: DecideRun,
  ) {}

  @Get('projects/:projectId/source-files')
  @RequirePermission('sync:read')
  async sourceFiles(@Param('projectId') projectId: string): Promise<SourceFileList> {
    return { items: await this.queries.listFiles(projectId) };
  }

  @Get('projects/:projectId/sync-runs/:runId')
  @RequirePermission('sync:read')
  run(@Param('projectId') projectId: string, @Param('runId') runId: string): Promise<SyncRun> {
    return this.queries.getRun(projectId, runId);
  }

  @Post('projects/:projectId/sync-runs/:runId/confirm')
  @HttpCode(200)
  @RequirePermission('sync:run')
  confirm(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('runId') runId: string,
  ): Promise<SyncRun> {
    return this.decide.confirm(actorOf(auth), projectId, runId);
  }

  @Post('projects/:projectId/sync-runs/:runId/reject')
  @HttpCode(200)
  @RequirePermission('sync:run')
  reject(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('runId') runId: string,
  ): Promise<SyncRun> {
    return this.decide.reject(actorOf(auth), projectId, runId);
  }
}
