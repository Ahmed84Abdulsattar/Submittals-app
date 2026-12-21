import type {
  CommitImport,
  FileAction,
  FileActionPreview,
  FileActionResult,
  FileDetail,
  FileListQuery,
  FilePage,
  ImportAttention,
  ReviewDecisionRequest,
  ReviewDecisionResult,
  ReviewRowListQuery,
  ReviewRowPage,
  SourceFileList,
  SyncRun,
  UploadAnalysis,
} from '@innovo/contracts';

/** Source files, sync runs and the two-step import (unified and old-format logs) of the Import page. */
export interface SyncApi {
  listSourceFiles(projectId: string): Promise<SourceFileList>;
  /** Poll this after an import: the run may still be RUNNING. */
  getSyncRun(projectId: string, runId: string): Promise<SyncRun>;
  /** Applies a run in NEEDS_CONFIRMATION (admin for LEGACY_SWITCH). Idempotent. */
  confirmSyncRun(projectId: string, runId: string): Promise<SyncRun>;
  /** Discards a held run; the last good data stays live. */
  rejectSyncRun(projectId: string, runId: string): Promise<SyncRun>;
  /**
   * One-step import, step 1 (D30): reads any .xlsx and writes nothing. Narrow on `outcome`: READY (check and commit),
   * MAPPING_REQUIRED (old format, complete the columns) or REFUSED (e.g. PROJECT_CODE_PLACEHOLDER). The upload is kept 24 hours.
   */
  analyseUpload(file: File): Promise<UploadAnalysis>;
  /**
   * One-step import, step 2: imports the analysed upload with the edited log type / project (creates the project when it
   * is missing; admin). 202 with the run. Problems: UPLOAD_EXPIRED, PROJECT_CODE_PLACEHOLDER, IMPORT_FILE_INVALID.
   */
  commitImport(uploadId: string, input: CommitImport): Promise<SyncRun>;
}

/** Import area v2 (D32 to D35): every uploaded file, its actions, rows held for review and the Import hub. Admin only. */
export interface FilesApi {
  /** Every file of the projects the caller may see, newest first. */
  listFiles(query?: FileListQuery): Promise<FilePage>;
  getFile(fileId: string): Promise<FileDetail>;
  /** What the action would do, in plain English, for the confirm dialog (`allowed` false = it would be refused). */
  previewFileAction(fileId: string, action: FileAction): Promise<FileActionPreview>;
  /**
   * Runs Undo import, Use again or Delete (the file and its submittals go for good; the previous file is used again when
   * this one was In use). 409 FILE_ACTION_NOT_ALLOWED (the problem detail is the reason) when the preview said not allowed.
   */
  runFileAction(fileId: string, action: FileAction): Promise<FileActionResult>;
  /** Rows of one file held for review, with counts. */
  listFileReviewRows(
    fileId: string,
    query?: Omit<ReviewRowListQuery, 'fileId' | 'projectId'>,
  ): Promise<ReviewRowPage>;
  /** Rows held for review across files (only files that are In use or waiting), with counts. */
  listReviewRows(query?: ReviewRowListQuery): Promise<ReviewRowPage>;
  /** Accept or reject the given rows, or every pending row of one file (`fileId`). */
  decideReviewRows(input: ReviewDecisionRequest): Promise<ReviewDecisionResult>;
  /** The Import hub: waiting syncs, rows to review, the last five files. */
  getImportAttention(): Promise<ImportAttention>;
}
