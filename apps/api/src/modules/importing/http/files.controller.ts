import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, UseInterceptors } from '@nestjs/common';
import {
  ReviewDecisionRequestSchema,
  fileQueryFromParams,
  reviewRowQueryFromParams,
  type FileActionPreview as FileActionPreviewDto,
  type FileActionResult,
  type FileDetail,
  type FileListQuery,
  type FilePage,
  type ImportAttention,
  type ReviewDecisionRequest,
  type ReviewDecisionResult,
  type ReviewRowListQuery,
  type ReviewRowPage,
} from '@innovo/contracts';
import { Auth, ProblemException, RequirePermission, ZodBody, ZodQuery, pageWindow, toPage, type RequestAuth } from '../../../common';
import { GetAttentionSummary } from '../application/attention-summary.use-case';
import { DecideReviewRows } from '../application/decide-review-rows.use-case';
import { DeleteFile } from '../application/delete-file.use-case';
import { ListFiles } from '../application/list-files.use-case';
import { ListReviewRows } from '../application/list-review-rows.use-case';
import { PreviewFileAction } from '../application/preview-file-action.use-case';
import { ReuseFile } from '../application/reuse-file.use-case';
import { UndoFile } from '../application/undo-file.use-case';
import { detailOf, missingFilesOf, previewOf, reviewRowOf, summaries, summaryOf, unmatchedFileOf } from './files.presenter';
import { ImportingErrorInterceptor } from './importing-error.interceptor';
import { actorOf } from './request-actor';

const DAY_MS = 86_400_000;

/** Import area v2 (D32 to D35): files, their actions, rows held for review, the hub summary. Thin: validate, call, map. */
@Controller()
@UseInterceptors(ImportingErrorInterceptor)
export class FilesController {
  constructor(
    @Inject(ListFiles) private readonly files: ListFiles,
    @Inject(PreviewFileAction) private readonly preview: PreviewFileAction,
    @Inject(UndoFile) private readonly undo: UndoFile,
    @Inject(ReuseFile) private readonly reuse: ReuseFile,
    @Inject(DeleteFile) private readonly remove: DeleteFile,
    @Inject(ListReviewRows) private readonly reviewRows: ListReviewRows,
    @Inject(DecideReviewRows) private readonly decide: DecideReviewRows,
    @Inject(GetAttentionSummary) private readonly attention: GetAttentionSummary,
  ) {}

  @Get('files')
  @RequirePermission('sync:manage')
  async list(@Auth() auth: RequestAuth, @Query(new ZodQuery(fileQueryFromParams)) query: FileListQuery): Promise<FilePage> {
    const window = pageWindow(query);
    const all = summaries(
      await this.files.execute(actorOf(auth), {
        ...(query.projectId === undefined ? {} : { projectId: query.projectId }),
        ...(query.logType === undefined ? {} : { logType: query.logType }),
        ...(query.status === undefined ? {} : { status: query.status }),
        ...(query.uploadedBy === undefined ? {} : { uploadedBy: query.uploadedBy }),
        ...(query.from === undefined ? {} : { from: new Date(`${query.from}T00:00:00.000Z`) }),
        // Inclusive UTC day.
        ...(query.to === undefined ? {} : { to: new Date(Date.parse(`${query.to}T00:00:00.000Z`) + DAY_MS - 1) }),
      }),
    );
    return toPage(all.slice(window.skip, window.skip + window.take), all.length, window);
  }

  @Get('files/:fileId')
  @RequirePermission('sync:manage')
  async detail(@Auth() auth: RequestAuth, @Param('fileId') fileId: string): Promise<FileDetail> {
    const { file, history } = await this.files.detail(actorOf(auth), fileId);
    const dto = detailOf(file, history);
    if (dto === null) throw new ProblemException('NOT_FOUND', `File "${fileId}" was not found`);
    return dto;
  }

  @Get('files/:fileId/undo/preview')
  @RequirePermission('sync:manage')
  async undoPreview(@Auth() auth: RequestAuth, @Param('fileId') fileId: string): Promise<FileActionPreviewDto> {
    return previewOf(await this.preview.execute(actorOf(auth), fileId, 'undo'));
  }

  @Get('files/:fileId/reuse/preview')
  @RequirePermission('sync:manage')
  async reusePreview(@Auth() auth: RequestAuth, @Param('fileId') fileId: string): Promise<FileActionPreviewDto> {
    return previewOf(await this.preview.execute(actorOf(auth), fileId, 'reuse'));
  }

  @Get('files/:fileId/delete/preview')
  @RequirePermission('sync:manage')
  async deletePreview(@Auth() auth: RequestAuth, @Param('fileId') fileId: string): Promise<FileActionPreviewDto> {
    return previewOf(await this.preview.execute(actorOf(auth), fileId, 'delete'));
  }

  @Post('files/:fileId/undo')
  @HttpCode(200)
  @RequirePermission('sync:manage')
  async undoFile(@Auth() auth: RequestAuth, @Param('fileId') fileId: string): Promise<FileActionResult> {
    const { restoredFileId } = await this.undo.execute(actorOf(auth), fileId);
    return this.result(auth, 'UNDO', fileId, restoredFileId);
  }

  @Post('files/:fileId/reuse')
  @HttpCode(200)
  @RequirePermission('sync:manage')
  async reuseFile(@Auth() auth: RequestAuth, @Param('fileId') fileId: string): Promise<FileActionResult> {
    await this.reuse.execute(actorOf(auth), fileId);
    return this.result(auth, 'REUSE', fileId, fileId);
  }

  @Delete('files/:fileId')
  @RequirePermission('sync:manage')
  async deleteFile(@Auth() auth: RequestAuth, @Param('fileId') fileId: string): Promise<FileActionResult> {
    const { restoredFileId } = await this.remove.execute(actorOf(auth), fileId);
    return { action: 'DELETE', file: null, nowInUse: restoredFileId === null ? null : await this.summary(auth, restoredFileId) };
  }

  @Get('files/:fileId/review-rows')
  @RequirePermission('sync:manage')
  fileReviewRows(
    @Auth() auth: RequestAuth,
    @Param('fileId') fileId: string,
    @Query(new ZodQuery(reviewRowQueryFromParams)) query: ReviewRowListQuery,
  ): Promise<ReviewRowPage> {
    return this.reviewPage(auth, { ...query, fileId });
  }

  @Get('review-rows')
  @RequirePermission('sync:manage')
  allReviewRows(@Auth() auth: RequestAuth, @Query(new ZodQuery(reviewRowQueryFromParams)) query: ReviewRowListQuery): Promise<ReviewRowPage> {
    return this.reviewPage(auth, query);
  }

  @Post('review-rows/decisions')
  @HttpCode(200)
  @RequirePermission('sync:manage')
  async decisions(@Auth() auth: RequestAuth, @Body(new ZodBody(ReviewDecisionRequestSchema)) body: ReviewDecisionRequest): Promise<ReviewDecisionResult> {
    const actor = actorOf(auth);
    if (body.fileId !== undefined) return { updated: (await this.decide.execute(actor, body.fileId, { ids: null, decision: body.decision })).decided };
    return { updated: await this.decide.executeIds(actor, body.ids ?? [], body.decision) };
  }

  @Get('imports/attention')
  @RequirePermission('sync:manage')
  async importAttention(@Auth() auth: RequestAuth): Promise<ImportAttention> {
    const a = await this.attention.execute(actorOf(auth));
    return {
      waitingSyncs: a.waitingFiles.length,
      waitingFiles: summaries(a.waitingFiles).slice(0, 5),
      rowsToReview: a.rowsToReview,
      recentFiles: summaries(a.recentFiles).slice(0, 5),
      failedSyncs: a.failedFiles.length,
      failedFiles: summaries(a.failedFiles).slice(0, 5),
      missingLogs: a.missingFiles.length,
      missingFiles: missingFilesOf(a.missingFiles).slice(0, 5),
      unmatchedCount: a.unmatchedFiles.length,
      unmatchedFiles: a.unmatchedFiles.slice(0, 5).map(unmatchedFileOf),
    };
  }

  private async reviewPage(auth: RequestAuth, query: ReviewRowListQuery): Promise<ReviewRowPage> {
    const window = pageWindow(query);
    const filter = {
      ...(query.projectId === undefined ? {} : { projectId: query.projectId }),
      ...(query.fileId === undefined ? {} : { fileId: query.fileId }),
      ...(query.logType === undefined ? {} : { logType: query.logType }),
    };
    const page = await this.reviewRows.execute(actorOf(auth), filter, query.decision, window);
    const items = page.items.flatMap((r) => reviewRowOf(r) ?? []);
    return { ...toPage(items, page.total, window), counts: page.counts };
  }

  private async summary(auth: RequestAuth, fileId: string) {
    const { file } = await this.files.detail(actorOf(auth), fileId);
    return summaryOf(file);
  }

  private async result(auth: RequestAuth, action: FileActionResult['action'], fileId: string, inUseId: string | null): Promise<FileActionResult> {
    return { action, file: await this.summary(auth, fileId), nowInUse: inUseId === null ? null : await this.summary(auth, inUseId) };
  }
}
