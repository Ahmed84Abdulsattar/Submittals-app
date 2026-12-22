import { Body, Controller, HttpCode, Inject, Param, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CommitImportSchema, type CommitImport as CommitImportBody, type SyncRun, type UploadAnalysis } from '@innovo/contracts';
import type { Response } from 'express';
import { Auth, ProblemException, RequirePermission, UPLOAD_SLOTS, UploadGate, UploadTooLarge, ZodBody, type RequestAuth } from '../../../common';
import { AnalyseUpload } from '../application/analyse-upload.use-case';
import { CommitImport } from '../application/commit-import.use-case';
import type { SyncOutcome } from '../application/sync-request';
import { ImportFileRejectedError } from '../domain/errors';
import { actorOf } from './request-actor';
import { requireFile, type UploadedLogFile } from './upload-fields';

/** A refused file is a 422 with its rejection code in `errors[]`; the same bytes again answer 200 with the old run. */
const rejectedFile = ({ code, message }: { code: string; message: string }): ProblemException =>
  new ProblemException('IMPORT_FILE_INVALID', message, [{ path: 'file', message, code }]);

function answer(outcome: SyncOutcome, response: Response): SyncRun {
  if (outcome.rejection !== null) throw rejectedFile(outcome.rejection);
  if (outcome.reused) response.status(200);
  return outcome.run;
}

/**
 * Manual upload, the fallback source (ADR-0008), in two steps (D30): analyse any .xlsx (unified or old-format, ADR-0011),
 * then commit it with the (edited) log type and project. Thin: validate, call, map. The commit answers 202 with the run
 * (an upload is applied before it answers, so the run is already final or held).
 */
@Controller()
@UploadTooLarge(() => new ImportFileRejectedError('TOO_LARGE', 'The file is larger than the upload limit.'))
export class UploadController {
  constructor(
    @Inject(AnalyseUpload) private readonly analyseUpload: AnalyseUpload,
    @Inject(CommitImport) private readonly commitImport: CommitImport,
  ) {}

  /** D30 step 1: any .xlsx is analysed (format, log type, project, counts, skipped rows); nothing is written. */
  @Post('imports/analyse')
  @HttpCode(200)
  @RequirePermission('sync:run')
  // Excel logs have their own upload slots: slow attachment uploads never hold up an import.
  @UseInterceptors(UploadGate(UPLOAD_SLOTS.workbooks), FileInterceptor('file'))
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
}
