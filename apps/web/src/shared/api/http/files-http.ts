import {
  FileActionPreviewSchema,
  FileActionResultSchema,
  FileDetailSchema,
  FilePageSchema,
  ImportAttentionSchema,
  ReviewDecisionResultSchema,
  ReviewRowPageSchema,
  fileQueryToParams,
  reviewRowQueryToParams,
  type FileAction,
  type FileActionPreview,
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
import type { FilesApi } from '../api-client';
import { enc } from './http-base';
import { ReportingHttp } from './reporting-http';

const filePath = (fileId: string): string => `/files/${enc(fileId)}`;
const SEGMENT: Readonly<Record<FileAction, string>> = {
  UNDO: 'undo',
  REUSE: 'reuse',
  DELETE: 'delete',
};

/** Import area v2 (D32 to D35): files, their actions, rows to review and the Import hub. Admin only. */
export abstract class FilesHttp extends ReportingHttp implements FilesApi {
  listFiles(query: FileListQuery = {}): Promise<FilePage> {
    return this.transport.json('GET', '/files', FilePageSchema, {
      params: fileQueryToParams(query),
    });
  }

  getFile(fileId: string): Promise<FileDetail> {
    return this.transport.json('GET', filePath(fileId), FileDetailSchema);
  }

  previewFileAction(fileId: string, action: FileAction): Promise<FileActionPreview> {
    return this.transport.json(
      'GET',
      `${filePath(fileId)}/${SEGMENT[action]}/preview`,
      FileActionPreviewSchema,
    );
  }

  undoFile(fileId: string): Promise<FileActionResult> {
    return this.transport.json('POST', `${filePath(fileId)}/undo`, FileActionResultSchema);
  }

  reuseFile(fileId: string): Promise<FileActionResult> {
    return this.transport.json('POST', `${filePath(fileId)}/reuse`, FileActionResultSchema);
  }

  deleteFile(fileId: string): Promise<FileActionResult> {
    return this.transport.json('DELETE', filePath(fileId), FileActionResultSchema);
  }

  runFileAction(fileId: string, action: FileAction): Promise<FileActionResult> {
    if (action === 'UNDO') return this.undoFile(fileId);
    if (action === 'REUSE') return this.reuseFile(fileId);
    return this.deleteFile(fileId);
  }

  listFileReviewRows(
    fileId: string,
    query: Omit<ReviewRowListQuery, 'fileId' | 'projectId'> = {},
  ): Promise<ReviewRowPage> {
    return this.transport.json('GET', `${filePath(fileId)}/review-rows`, ReviewRowPageSchema, {
      params: reviewRowQueryToParams(query),
    });
  }

  listReviewRows(query: ReviewRowListQuery = {}): Promise<ReviewRowPage> {
    return this.transport.json('GET', '/review-rows', ReviewRowPageSchema, {
      params: reviewRowQueryToParams(query),
    });
  }

  decideReviewRows(input: ReviewDecisionRequest): Promise<ReviewDecisionResult> {
    return this.transport.json('POST', '/review-rows/decisions', ReviewDecisionResultSchema, {
      json: input,
    });
  }

  getImportAttention(): Promise<ImportAttention> {
    return this.transport.json('GET', '/imports/attention', ImportAttentionSchema);
  }
}
