import {
  CommitImportSchema,
  ConfirmLegacyMappingSchema,
  LegacyUploadResultSchema,
  RowWarningPageSchema,
  SkippedRowPageSchema,
  SourceFileListSchema,
  SyncRunPageSchema,
  SyncRunSchema,
  UndoImportResultSchema,
  UploadAnalysisSchema,
  rowWarningQueryToParams,
  skippedRowQueryToParams,
  syncRunQueryToParams,
  uploadQueryToParams,
  isMappingRequired,
  type CommitImport,
  type ConfirmLegacyMapping,
  type LegacyUploadFields,
  type LegacyUploadResult,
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
  type UploadAnalysis,
} from '@innovo/contracts';
import type { SyncApi, UploadOptions } from '../api-client';
import { ApiError } from '../errors';
import { enc, projectPath } from './http-base';
import { ProjectsHttp } from './projects-http';

const runPath = (projectId: string, runId: string): string =>
  `${projectPath(projectId)}/sync-runs/${enc(runId)}`;

/** Source files, sync runs and both kinds of manual upload. */
export abstract class SyncHttp extends ProjectsHttp implements SyncApi {
  listSourceFiles(projectId: string): Promise<SourceFileList> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/source-files`,
      SourceFileListSchema,
    );
  }

  listSyncRuns(projectId: string, query: SyncRunListQuery = {}): Promise<SyncRunPage> {
    return this.transport.json('GET', `${projectPath(projectId)}/sync-runs`, SyncRunPageSchema, {
      params: syncRunQueryToParams(query),
    });
  }

  getSyncRun(projectId: string, runId: string): Promise<SyncRun> {
    return this.transport.json('GET', runPath(projectId, runId), SyncRunSchema);
  }

  listSkippedRows(
    projectId: string,
    runId: string,
    query: SkippedRowListQuery = {},
  ): Promise<SkippedRowPage> {
    return this.transport.json(
      'GET',
      `${runPath(projectId, runId)}/skipped`,
      SkippedRowPageSchema,
      {
        params: skippedRowQueryToParams(query),
      },
    );
  }

  listRowWarnings(projectId: string, query: RowWarningListQuery = {}): Promise<RowWarningPage> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/row-warnings`,
      RowWarningPageSchema,
      {
        params: rowWarningQueryToParams(query),
      },
    );
  }

  triggerSync(projectId: string, input: TriggerSync = {}): Promise<SyncRun> {
    return this.transport.json('POST', `${projectPath(projectId)}/sync`, SyncRunSchema, {
      json: input,
    });
  }

  confirmSyncRun(projectId: string, runId: string): Promise<SyncRun> {
    return this.transport.json('POST', `${runPath(projectId, runId)}/confirm`, SyncRunSchema);
  }

  rejectSyncRun(projectId: string, runId: string): Promise<SyncRun> {
    return this.transport.json('POST', `${runPath(projectId, runId)}/reject`, SyncRunSchema);
  }

  uploadLogFile(
    projectId: string | null,
    file: File,
    options: UploadOptions = {},
  ): Promise<SyncRun> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    if (options.logType !== undefined) formData.append('logType', options.logType);
    const path =
      projectId === null ? '/source-files/upload' : `${projectPath(projectId)}/source-files/upload`;
    return this.transport.json('POST', path, SyncRunSchema, {
      formData,
      params: dryRunParams(options),
    });
  }

  async uploadLegacyFile(
    projectId: string,
    file: File,
    fields: LegacyUploadFields,
    options: Pick<UploadOptions, 'dryRun'> = {},
  ): Promise<SyncRun> {
    const result = await this.uploadLegacyLog(projectId, file, fields, options);
    if (isMappingRequired(result))
      throw new ApiError(409, `${projectPath(projectId)}/legacy-files`, {
        type: 'about:blank',
        title: 'Mapping required',
        status: 409,
        code: 'CONFLICT',
        detail: 'This file needs a column mapping: use uploadLegacyLog.',
      });
    return result;
  }

  uploadLegacyLog(
    projectId: string,
    file: File,
    fields: LegacyUploadFields,
    options: Pick<UploadOptions, 'dryRun'> = {},
  ): Promise<LegacyUploadResult> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append('logType', fields.logType);
    if (fields.profileId !== undefined) formData.append('profileId', fields.profileId);
    if (fields.replacesFileId !== undefined)
      formData.append('replacesFileId', fields.replacesFileId);
    return this.transport.json(
      'POST',
      `${projectPath(projectId)}/legacy-files`,
      LegacyUploadResultSchema,
      { formData, params: dryRunParams(options) },
    );
  }

  confirmLegacyMapping(projectId: string, input: ConfirmLegacyMapping): Promise<SyncRun> {
    return this.transport.json('POST', `${projectPath(projectId)}/legacy-mapping`, SyncRunSchema, {
      json: ConfirmLegacyMappingSchema.parse(input),
    });
  }

  analyseUpload(file: File): Promise<UploadAnalysis> {
    const formData = new FormData();
    formData.append('file', file, file.name);
    return this.transport.json('POST', '/imports/analyse', UploadAnalysisSchema, { formData });
  }

  commitImport(uploadId: string, input: CommitImport): Promise<SyncRun> {
    return this.transport.json('POST', `/imports/${enc(uploadId)}/commit`, SyncRunSchema, {
      json: CommitImportSchema.parse(input),
    });
  }

  undoImport(projectId: string, runId: string): Promise<UndoImportResult> {
    return this.transport.json('POST', `${runPath(projectId, runId)}/undo`, UndoImportResultSchema);
  }

  deleteSourceFile(projectId: string, fileId: string): Promise<void> {
    return this.transport.empty('DELETE', `${projectPath(projectId)}/source-files/${enc(fileId)}`);
  }
}

function dryRunParams(options: Pick<UploadOptions, 'dryRun'>): URLSearchParams | undefined {
  return options.dryRun === true ? uploadQueryToParams({ dryRun: true }) : undefined;
}
