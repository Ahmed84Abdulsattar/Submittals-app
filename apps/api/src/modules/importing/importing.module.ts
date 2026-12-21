import { Module } from '@nestjs/common';
import { MulterModule } from '@nestjs/platform-express';
import { APP_CONFIG, type AppConfig } from '../../platform/config';
import { FilesModule } from '../files';
import { SharePointModule } from '../integrations/sharepoint';
import { ProjectsModule } from '../projects';
import { SubmittalsModule } from '../submittals';
import { AnalyseUpload } from './application/analyse-upload.use-case';
import { CommitImport } from './application/commit-import.use-case';
import { DeleteFile } from './application/delete-file.use-case';
import { UndoImport } from './application/undo-import.use-case';
import { ActiveSourceFiles } from './application/active-source-files';
import { LegacyUpload } from './application/legacy-upload.use-case';
import { DecideRun } from './application/decide-run.use-case';
import { DecideReviewRows } from './application/decide-review-rows.use-case';
import { GetAttentionSummary } from './application/attention-summary.use-case';
import { ProjectImportOverview, ProjectImportOverviewService } from './application/project-import-overview';
import { IMPORT_PROJECT_DATA, ImportingProjectPurge } from './application/project-purge';
import { FILE_CATALOG } from './application/file-catalog';
import { ListFiles } from './application/list-files.use-case';
import { ListReviewRows } from './application/list-review-rows.use-case';
import { PreviewFileAction } from './application/preview-file-action.use-case';
import { OldFormatLog } from './application/old-format-log';
import { PreviousFile } from './application/previous-file';
import { FileRestorer } from './application/restore-file';
import { REVIEW_ROWS } from './application/review-ports';
import { ReuseFile } from './application/reuse-file.use-case';
import { UndoFile } from './application/undo-file.use-case';
import {
  FILE_REPOSITORY,
  IMPORT_AUDIT,
  IMPORT_SETTINGS,
  IMPORT_UNIT_OF_WORK,
  LEGACY_MAPPINGS,
  PENDING_UPLOADS,
  PROJECTS_DIRECTORY,
  PROJECT_VISIBILITY,
  RUN_LOCK,
  RUN_REPOSITORY,
  SYNC_ROWS,
} from './application/ports';
import { RunApplier } from './application/run-applier';
import { RunEvents } from './application/run-events';
import { SyncFile } from './application/sync-file.use-case';
import { SyncJobsRegistration } from './application/sync-jobs.registration';
import { SyncQueries } from './application/sync-queries.use-case';
import { PruneRunDetails, PruneRunDetailsRegistration, RUN_DETAILS } from './application/prune-run-details.use-case';
import { FILE_HISTORY, PruneFileHistory, PruneFileHistoryRegistration } from './application/prune-file-history.use-case';
import { KEPT_UPLOADS, SweepUploads, SweepUploadsRegistration } from './application/sweep-uploads.use-case';
import { SyncSharePointFile } from './application/sync-share-point-file.use-case';
import { UnreadSharePointFile } from './application/unread-share-point-file';
import { WORKBOOK_READER } from './application/workbook-jobs';
import { ImportingErrorInterceptor } from './http/importing-error.interceptor';
import { FilesController } from './http/files.controller';
import { SyncController } from './http/sync.controller';
import { UploadController } from './http/upload.controller';
import { logUploadOptions } from './http/upload-fields';
import { PrismaLegacyMappings } from './infrastructure/prisma-legacy-mappings';
import { PrismaKeptUploads } from './infrastructure/prisma-kept-uploads';
import { PrismaPendingUploads } from './infrastructure/prisma-pending-uploads';
import { PrismaImportAudit } from './infrastructure/prisma-import-audit';
import { ProjectImportOverviewAdapter } from './infrastructure/project-import-overview.adapter';
import { PROJECT_IMPORT_OVERVIEW } from '../projects';
import { PrismaFileCatalog } from './infrastructure/prisma-file-catalog';
import { PrismaImportProjectData } from './infrastructure/prisma-project-purge';
import { PrismaReviewRows } from './infrastructure/prisma-review-rows';
import { PrismaFileRepository } from './infrastructure/prisma-file.repository';
import { PrismaRunDetails } from './infrastructure/prisma-run-details';
import { PrismaFileHistory } from './infrastructure/prisma-file-history';
import { PrismaRunRepository } from './infrastructure/prisma-run.repository';
import { ProjectsAdapter } from './infrastructure/projects.adapter';
import { ImportUnitOfWork, PgRunLock } from './infrastructure/run-lock';
import { SubmittalRowsAdapter } from './infrastructure/submittal-rows.adapter';
import { WorkbookThreadPool } from './infrastructure/workbook-thread-pool';

/**
 * Bounded context `importing` (docs/02 §3). Owner: data-engineer.
 * Source files, sync runs, row warnings, skipped rows, holds and mapping profiles; the sync pipeline of docs/02 §6
 * (parse with packages/importer, plan, holds, one transaction) and the transitional legacy path (ADR-0011).
 */
@Module({
  imports: [
    FilesModule,
    SharePointModule,
    ProjectsModule,
    SubmittalsModule,
    // Multipart limits and file-name charset of the log uploads (security review L6, penetration test F4): see logUploadOptions.
    MulterModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => logUploadOptions(config.storage.uploadMaxBytes),
    }),
  ],
  controllers: [SyncController, UploadController, FilesController],
  exports: [ActiveSourceFiles, ProjectImportOverview, ImportingProjectPurge],
  providers: [
    ImportingErrorInterceptor,
    ProjectsAdapter,
    { provide: PROJECTS_DIRECTORY, useExisting: ProjectsAdapter },
    { provide: PROJECT_VISIBILITY, useExisting: ProjectsAdapter },
    { provide: SYNC_ROWS, useClass: SubmittalRowsAdapter },
    { provide: FILE_REPOSITORY, useClass: PrismaFileRepository },
    { provide: RUN_REPOSITORY, useClass: PrismaRunRepository },
    { provide: REVIEW_ROWS, useClass: PrismaReviewRows },
    { provide: FILE_CATALOG, useClass: PrismaFileCatalog },
    { provide: RUN_LOCK, useClass: PgRunLock },
    { provide: IMPORT_AUDIT, useClass: PrismaImportAudit },
    { provide: LEGACY_MAPPINGS, useClass: PrismaLegacyMappings },
    PruneRunDetails,
    PruneRunDetailsRegistration,
    { provide: RUN_DETAILS, useClass: PrismaRunDetails },
    PruneFileHistory,
    PruneFileHistoryRegistration,
    { provide: FILE_HISTORY, useClass: PrismaFileHistory },
    { provide: PENDING_UPLOADS, useClass: PrismaPendingUploads },
    { provide: KEPT_UPLOADS, useClass: PrismaKeptUploads },
    { provide: IMPORT_UNIT_OF_WORK, useClass: ImportUnitOfWork },
    { provide: IMPORT_SETTINGS, inject: [APP_CONFIG], useFactory: (config: AppConfig) => config.syncHolds },
    // Workbooks are parsed in a small worker-thread pool, never on the event loop (security review L7).
    { provide: WORKBOOK_READER, useFactory: () => new WorkbookThreadPool() },
    ActiveSourceFiles,
    RunApplier,
    RunEvents,
    SyncFile,
    DecideRun,
    LegacyUpload,
    AnalyseUpload,
    CommitImport,
    UndoImport,
    FileRestorer,
    PreviousFile,
    OldFormatLog,
    UndoFile,
    ReuseFile,
    DeleteFile,
    ListFiles,
    ProjectImportOverviewService,
    { provide: PROJECT_IMPORT_OVERVIEW, useClass: ProjectImportOverviewAdapter },
    { provide: ProjectImportOverview, useExisting: ProjectImportOverviewService },
    ListReviewRows,
    PreviewFileAction,
    DecideReviewRows,
    GetAttentionSummary,
    SyncQueries,
    SweepUploads,
    SweepUploadsRegistration,
    UnreadSharePointFile,
    SyncSharePointFile,
    SyncJobsRegistration,
    { provide: IMPORT_PROJECT_DATA, useClass: PrismaImportProjectData },
    ImportingProjectPurge,
  ],
})
export class ImportingModule {}
