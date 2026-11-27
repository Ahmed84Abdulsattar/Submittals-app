import { Body, Controller, HttpCode, Inject, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CommitImportSchema,
  ConfirmLegacyMappingSchema,
  uploadQueryFromParams,
  type CommitImport as CommitImportBody,
  type ConfirmLegacyMapping,
  type LegacyUploadResult,
  type SyncRun,
  type UploadAnalysis,
  type UploadQuery,
} from '@innovo/contracts';
import type { Response } from 'express';
import { Auth, ProblemException, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { AnalyseUpload } from '../application/analyse-upload.use-case';
import { CommitImport } from '../application/commit-import.use-case';
import { LegacyUpload } from '../application/legacy-upload.use-case';
import type { SyncOutcome } from '../application/sync-request';
import { SyncFile } from '../application/sync-file.use-case';
import { ImportingErrorInterceptor } from './importing-error.interceptor';
import { actorOf } from './request-actor';
import { legacyFields, requireFile, unifiedFields, type UploadedLogFile } from './upload-fields';

type Fields = Record<string, unknown> | undefined;

/** A refused file is a 422 with its rejection code in `errors[]`; the same bytes again answer 200 with the old run. */
const rejectedFile = ({ code, message }: { code: string; message: string }): ProblemException =>
  new ProblemException('IMPORT_FILE_INVALID', message, [{ path: 'file', message, code }]);

function answer(outcome: SyncOutcome, response: Response): SyncRun {
  if (outcome.rejection !== null) throw rejectedFile(outcome.rejection);
  if (outcome.reused) response.status(200);
  return outcome.run;
}

/**
 * Manual upload, the fallback source (ADR-0008): unified logs (the project is read from cell C4, or fixed by the route)
 * and legacy logs (ADR-0011, an admin picks the profile). `?dryRun=true` reports without applying. Thin: validate, call,
 * map. Answers 202 with the run (an upload is applied before it answers, so the run is already final or held).
 */
@Controller()
@UseInterceptors(ImportingErrorInterceptor)
export class UploadController {
  constructor(
    @Inject(SyncFile) private readonly sync: SyncFile,
    @Inject(LegacyUpload) private readonly legacyUpload: LegacyUpload,
    @Inject(AnalyseUpload) private readonly analyseUpload: AnalyseUpload,
    @Inject(CommitImport) private readonly commitImport: CommitImport,
  ) {}

  /** D30 step 1: any .xlsx is analysed (format, log type, project, counts, skipped rows); nothing is written. */
  @Post('imports/analyse')
  @HttpCode(200)
  @RequirePermission('sync:run')
  @UseInterceptors(FileInterceptor('file'))
  analyse(@Auth() auth: RequestAuth, @UploadedFile() file: UploadedLogFile | undefined): Promise<UploadAnalysis> {
    const upload = requireFile(file);
    return this.analyseUpload.execute(actorOf(auth), upload.originalname, new Uint8Array(upload.buffer));
  }

  /** D30 step 2: imports the analysed upload with the (edited) log type and project; creates the project when missing. */
  @Post('imports/:uploadId/commit')
  @HttpCode(202)
  @RequirePermission('sync:run')
  async commit(
    @Auth() auth: RequestAuth,
    @Param('uploadId') uploadId: string,
    @Body(new ZodBody(CommitImportSchema)) body: CommitImportBody,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SyncRun> {
    return answer(await this.commitImport.execute(actorOf(auth), uploadId, body), response);
  }

  @Post('source-files/upload')
  @HttpCode(202)
  @RequirePermission('sync:run')
  @UseInterceptors(FileInterceptor('file'))
  uploadByCode(
    @Auth() auth: RequestAuth,
    @UploadedFile() file: UploadedLogFile | undefined,
    @Body() body: Fields,
    @Query(new ZodQuery(uploadQueryFromParams)) query: UploadQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SyncRun> {
    return this.upload(auth, null, file, body, query, response);
  }

  @Post('projects/:projectId/source-files/upload')
  @HttpCode(202)
  @RequirePermission('sync:run')
  @UseInterceptors(FileInterceptor('file'))
  uploadToProject(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @UploadedFile() file: UploadedLogFile | undefined,
    @Body() body: Fields,
    @Query(new ZodQuery(uploadQueryFromParams)) query: UploadQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SyncRun> {
    return this.upload(auth, projectId, file, body, query, response);
  }

  @Post('projects/:projectId/legacy-files')
  @HttpCode(202)
  @RequirePermission('legacy:import')
  @UseInterceptors(FileInterceptor('file'))
  async uploadLegacy(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @UploadedFile() file: UploadedLogFile | undefined,
    @Body() body: Fields,
    @Query(new ZodQuery(uploadQueryFromParams)) query: UploadQuery,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LegacyUploadResult> {
    const upload = requireFile(file);
    const fields = legacyFields(body);
    const result = await this.legacyUpload.upload({
      actor: actorOf(auth),
      projectId,
      fileName: upload.originalname,
      bytes: new Uint8Array(upload.buffer),
      logType: fields.logType,
      profileId: fields.profileId ?? null,
      replacesFileId: fields.replacesFileId ?? null,
      dryRun: query.dryRun === true,
    });
    if (result.kind === 'mapping-required') {
      response.status(200);
      return result.value;
    }
    if (result.kind === 'rejected') throw rejectedFile(result.rejection);
    return answer(result.outcome, response);
  }

  /** The admin's confirmed column mapping: saved as the project's legacy profile, the stored upload is imported. */
  @Post('projects/:projectId/legacy-mapping')
  @HttpCode(202)
  @RequirePermission('legacy:import')
  async confirmMapping(
    @Auth() auth: RequestAuth,
    @Param('projectId') projectId: string,
    @Body(new ZodBody(ConfirmLegacyMappingSchema)) body: ConfirmLegacyMapping,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SyncRun> {
    return answer(await this.legacyUpload.confirm(actorOf(auth), projectId, body), response);
  }

  private async upload(
    auth: RequestAuth,
    projectId: string | null,
    file: UploadedLogFile | undefined,
    body: Fields,
    query: UploadQuery,
    response: Response,
  ): Promise<SyncRun> {
    const upload = requireFile(file);
    const fields = unifiedFields(body);
    const outcome = await this.sync.execute({
      actor: actorOf(auth),
      projectId,
      fileName: upload.originalname,
      bytes: new Uint8Array(upload.buffer),
      logType: fields.logType ?? null,
      dryRun: query.dryRun === true,
      trigger: 'UPLOAD',
      origin: 'UPLOAD',
      force: false,
      failIfBusy: false,
      sharepoint: null,
      legacy: null,
    });
    return answer(outcome, response);
  }
}
