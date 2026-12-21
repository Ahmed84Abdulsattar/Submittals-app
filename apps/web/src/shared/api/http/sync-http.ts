import {
  CommitImportSchema,
  SourceFileListSchema,
  SyncRunSchema,
  UploadAnalysisSchema,
  type CommitImport,
  type SourceFileList,
  type SyncRun,
  type UploadAnalysis,
} from '@innovo/contracts';
import type { SyncApi } from '../api-client';
import { enc, projectPath } from './http-base';
import { ProjectsHttp } from './projects-http';

const runPath = (projectId: string, runId: string): string =>
  `${projectPath(projectId)}/sync-runs/${enc(runId)}`;

/** Source files, sync runs and the two-step import of the Import page. */
export abstract class SyncHttp extends ProjectsHttp implements SyncApi {
  listSourceFiles(projectId: string): Promise<SourceFileList> {
    return this.transport.json(
      'GET',
      `${projectPath(projectId)}/source-files`,
      SourceFileListSchema,
    );
  }

  getSyncRun(projectId: string, runId: string): Promise<SyncRun> {
    return this.transport.json('GET', runPath(projectId, runId), SyncRunSchema);
  }

  confirmSyncRun(projectId: string, runId: string): Promise<SyncRun> {
    return this.transport.json('POST', `${runPath(projectId, runId)}/confirm`, SyncRunSchema);
  }

  rejectSyncRun(projectId: string, runId: string): Promise<SyncRun> {
    return this.transport.json('POST', `${runPath(projectId, runId)}/reject`, SyncRunSchema);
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
}
