import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, UseInterceptors } from '@nestjs/common';
import {
  TriggerSyncSchema,
  mappingQueryFromParams,
  rowWarningQueryFromParams,
  skippedRowQueryFromParams,
  syncRunQueryFromParams,
  type MappingProfileList,
  type MappingProfileQuery,
  type RowWarningListQuery,
  type RowWarningPage,
  type SkippedRowListQuery,
  type SkippedRowPage,
  type SourceFileList,
  type SyncRun,
  type SyncRunListQuery,
  type SyncRunPage,
  type TriggerSync,
  type UndoImportResult,
} from '@innovo/contracts';
import { Auth, RequirePermission, ZodBody, ZodQuery, pageWindow, toPage, type RequestAuth } from '../../../common';
import { DecideRun } from '../application/decide-run.use-case';
import { DeleteFile } from '../application/delete-file.use-case';
import { UndoImport } from '../application/undo-import.use-case';
import { SyncQueries } from '../application/sync-queries.use-case';
import { TriggerSync as TriggerSyncUseCase } from '../application/trigger-sync.use-case';
import { ImportingErrorInterceptor } from './importing-error.interceptor';
import { actorOf } from './request-actor';

/**
 * The sync status of a project and its decisions: source files, runs, skipped rows, row warnings, a manual SharePoint
 * sync, confirm / reject of a held run, and the read-only mapping profiles. Thin: validate, call, map.
 */
@Controller()
@UseInterceptors(ImportingErrorInterceptor)
export class SyncController {
  constructor(
    @Inject(SyncQueries) private readonly queries: SyncQueries,
    @Inject(TriggerSyncUseCase) private readonly trigger: TriggerSyncUseCase,
    @Inject(DecideRun) private readonly decide: DecideRun,
    @Inject(UndoImport) private readonly undo: UndoImport,
    @Inject(DeleteFile) private readonly deleteFile: DeleteFile,
  ) {}

  @Get('projects/:projectId/source-files')
  @RequirePermission('sync:read')
  async sourceFiles(@Param('projectId') projectId: string): Promise<SourceFileList> {
    return { items: await this.queries.listFiles(projectId) };
  }

  @Get('projects/:projectId/sync-runs')
  @RequirePermission('sync:read')
  async runs(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(syncRunQueryFromParams)) query: SyncRunListQuery,
  ): Promise<SyncRunPage> {
    const window = pageWindow(query);
    const page = await this.queries.listRuns(projectId, query, window);
    return toPage(page.items, page.total, window);
  }

  @Get('projects/:projectId/sync-runs/:runId')
  @RequirePermission('sync:read')
  run(@Param('projectId') projectId: string, @Param('runId') runId: string): Promise<SyncRun> {
    return this.queries.getRun(projectId, runId);
  }

  @Get('projects/:projectId/sync-runs/:runId/skipped')
  @RequirePermission('sync:read')
  async skipped(
    @Param('projectId') projectId: string,
    @Param('runId') runId: string,
    @Query(new ZodQuery(skippedRowQueryFromParams)) query: SkippedRowListQuery,
  ): Promise<SkippedRowPage> {
    const window = pageWindow(query);
    const page = await this.queries.listSkipped(projectId, runId, query, window);
    return toPage(page.items, page.total, window);
  }

  @Get('projects/:projectId/row-warnings')
  @RequirePermission('sync:read')
  async warnings(
    @Param('projectId') projectId: string,
    @Query(new ZodQuery(rowWarningQueryFromParams)) query: RowWarningListQuery,
  ): Promise<RowWarningPage> {
    const window = pageWindow(query);
    const page = await this.queries.listWarnings(projectId, query, window);
    return toPage(page.items, page.total, window);
  }

  @Post('projects/:projectId/sync')
  @HttpCode(202)
  @RequirePermission('sync:run')
  start(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Body(new ZodBody(TriggerSyncSchema)) body: TriggerSync,
  ): Promise<SyncRun> {
    return this.trigger.execute(actorOf(auth), projectId, body.logType ?? null);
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

  /** D31 (admin): the previous file and its data come back. */
  @Post('projects/:projectId/sync-runs/:runId/undo')
  @HttpCode(200)
  @RequirePermission('sync:manage')
  undoImport(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Param('runId') runId: string,
  ): Promise<UndoImportResult> {
    return this.undo.execute(actorOf(auth), projectId, runId);
  }

  /** D31 (admin): deletes an uploaded file that is not the active one. */
  @Delete('projects/:projectId/source-files/:fileId')
  @HttpCode(204)
  @RequirePermission('sync:manage')
  removeFile(@Auth() auth: RequestAuth, @Param('projectId') projectId: string, @Param('fileId') fileId: string): Promise<void> {
    return this.deleteFile.executeNotInUse(actorOf(auth), projectId, fileId);
  }

  @Get('mapping-profiles')
  @RequirePermission('mapping:read')
  async mappingProfiles(
    @Query(new ZodQuery(mappingQueryFromParams)) query: MappingProfileQuery,
  ): Promise<MappingProfileList> {
    return { items: await this.queries.profiles(query) };
  }
}
