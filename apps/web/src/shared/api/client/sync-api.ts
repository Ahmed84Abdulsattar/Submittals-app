import type {
  CommitImport,
  ConfirmLegacyMapping,
  FileAction,
  FileActionPreview,
  FileActionResult,
  FileDetail,
  FileListQuery,
  FilePage,
  ImportAttention,
  LegacyUploadFields,
  LegacyUploadResult,
  LogType,
  ReviewDecisionRequest,
  ReviewDecisionResult,
  ReviewRowListQuery,
  ReviewRowPage,
  RowWarningListQuery,
  RowWarningPage,
  SkippedRowListQuery,
  SkippedRowPage,
  SourceFileList,
  SyncRun,
  SyncRunListQuery,
  SyncRunPage,
  TriggerSync,
  UndoImportResult,
  UploadAnalysis,
} from '@innovo/contracts';

/** Options of the file uploads that return a sync run. */
export interface UploadOptions {
  /** Parse and report only: the run ends DRY_RUN and nothing is applied. */
  readonly dryRun?: boolean;
  /** Which log the file is; required for legacy files, detected from the sheet for unified ones when omitted. */
  readonly logType?: LogType;
}

/** Source files, sync runs, uploads (unified and legacy) and what a run found. */
export interface SyncApi {
  listSourceFiles(projectId: string): Promise<SourceFileList>;
  listSyncRuns(projectId: string, query?: SyncRunListQuery): Promise<SyncRunPage>;
  /** Poll this after an upload: the run may still be RUNNING. */
  getSyncRun(projectId: string, runId: string): Promise<SyncRun>;
  listSkippedRows(
    projectId: string,
    runId: string,
    query?: SkippedRowListQuery,
  ): Promise<SkippedRowPage>;
  listRowWarnings(projectId: string, query?: RowWarningListQuery): Promise<RowWarningPage>;
  /** Re-reads the SharePoint file(s). 409 SYNC_IN_PROGRESS while a run is active. */
  triggerSync(projectId: string, input?: TriggerSync): Promise<SyncRun>;
  /** Applies a run in NEEDS_CONFIRMATION (admin for LEGACY_SWITCH). Idempotent. */
  confirmSyncRun(projectId: string, runId: string): Promise<SyncRun>;
  /** Discards a held run; the last good data stays live. */
  rejectSyncRun(projectId: string, runId: string): Promise<SyncRun>;
  /**
   * Manual upload of a unified log (the fallback to SharePoint). With a `projectId` the file's Project Code (C4)
   * must match it; with `null` the project is found from C4 or created PENDING. Answers 202 with the run.
   */
  uploadLogFile(projectId: string | null, file: File, options?: UploadOptions): Promise<SyncRun>;
  /** Admin: manual upload of an old-format log through a legacy profile (ADR-0011). Answers 202 with the run. */
  uploadLegacyFile(
    projectId: string,
    file: File,
    fields: LegacyUploadFields,
    options?: Pick<UploadOptions, 'dryRun'>,
  ): Promise<SyncRun>;
  /**
   * Admin: manual upload of an old-format log of any layout. Without `fields.profileId` the API recognises a saved or
   * built-in layout (202 with the run) or answers `MAPPING_REQUIRED` with what it detected and writes nothing (200); then
   * call `confirmLegacyMapping`. Narrow the result with `isMappingRequired`.
   */
  uploadLegacyLog(
    projectId: string,
    file: File,
    fields: LegacyUploadFields,
    options?: Pick<UploadOptions, 'dryRun'>,
  ): Promise<LegacyUploadResult>;
  /** Admin: saves the column mapping as the project's legacy profile and imports the stored upload. Answers 202 with the run. */
  confirmLegacyMapping(projectId: string, input: ConfirmLegacyMapping): Promise<SyncRun>;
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
  /** Admin (D31): undoes the newest applied import; the previous file's data comes back. 409 IMPORT_UNDO_NOT_POSSIBLE. */
  undoImport(projectId: string, runId: string): Promise<UndoImportResult>;
  /** Admin (D31): deletes an uploaded file that is not the active one. 409 FILE_NOT_DELETABLE. */
  deleteSourceFile(projectId: string, fileId: string): Promise<void>;
}

/** Import area v2 (D32 to D35): every uploaded file, its actions, rows held for review and the Import hub. Admin only. */
export interface FilesApi {
  /** Every file of the projects the caller may see, newest first. */
  listFiles(query?: FileListQuery): Promise<FilePage>;
  getFile(fileId: string): Promise<FileDetail>;
  /** What the action would do, in plain English, for the confirm dialog (`allowed` false = it would be refused). */
  previewFileAction(fileId: string, action: FileAction): Promise<FileActionPreview>;
  /** 409 FILE_ACTION_NOT_ALLOWED (the problem detail is the reason) when the preview said not allowed. */
  undoFile(fileId: string): Promise<FileActionResult>;
  reuseFile(fileId: string): Promise<FileActionResult>;
  /** Deletes the file and its submittals for good; the previous file is used again when this one was In use. */
  deleteFile(fileId: string): Promise<FileActionResult>;
  /** Runs undo, reuse or delete by action name (same as the three methods above). */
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
