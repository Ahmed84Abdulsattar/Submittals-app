import { Module } from '@nestjs/common';
import { FilesModule } from '../files';
import { ProjectsModule } from '../projects';
import { AddComment, ListComments } from './application/comments';
import { CreateCorrectionUseCase } from './application/create-correction';
import { CorrectionDecisions } from './application/decide-correction';
import { ExportRegister } from './application/export-register';
import { ExportCorrections, ListCorrections, ListRowCorrections } from './application/list-corrections';
import { LOG_FILE_READER } from './application/log-file.port';
import {
  AUDIT_TRAIL,
  COMMENT_REPOSITORY,
  CORRECTION_REPOSITORY,
  LOG_LOCK,
  LOG_ROW_WRITER,
  LOG_VERSION_READER,
  PROJECT_SETTINGS_READER,
  ROW_REPOSITORY,
  UNIT_OF_WORK,
} from './application/ports';
import { GetDataChecks, GetPortfolioUpdates, GetProjectUpdates } from './application/project-updates';
import { SubmittalLookup } from './application/submittal-lookup';
import { SubmittalsProjectPurge } from './application/project-purge';
import { ReadModelRefresher } from './application/read-model-refresher';
import { FindLogsToReclassify, RECLASSIFY_STORE, ReclassifyLog } from './application/reclassify';
import { ReclassifyJobsRegistration } from './application/reclassify-jobs.registration';
import { RebuildRegisterIndex, RebuildRegisterIndexService } from './application/rebuild-register-index';
import { RegisterFreshness } from './application/register-freshness';
import { RegisterIndexJobsRegistration } from './application/register-index-jobs.registration';
import { REGISTER_INDEX_READER, REGISTER_INDEX_STORE } from './application/register-index.port';
import { RegisterIndexer } from './application/register-indexer';
import { RegisterPages } from './application/register-pages';
import { KpiDigests } from './application/kpi-digests';
import { CorrectionReconciler } from './application/reconcile-corrections';
import { GetRevisionHistory, GetSubmittal, ListSubmittals } from './application/register-queries';
import { EvaluatedLogs } from './application/evaluated-logs';
import { LogCache } from './application/log-cache';
import { RowViewLoader } from './application/row-view-loader';
import { GetFilterOptions, ListPortfolioSubmittals, SubmittalReports, SubmittalReportsService } from './application/portfolio-queries';
import { GetSubmittalHistory, SUBMITTAL_CHANGE_STORE } from './application/submittal-history';
import { SubmittalLog, SubmittalLogService } from './application/submittal-log';
import { ApplySync, CountFileRows, LastRetiredLegacy, LoadLogRows, PurgeFileRows, RestoreLegacyRows, RetireLegacyRows } from './application/sync-log';
import { CorrectionListsController } from './http/correction-lists.controller';
import { CorrectionsController } from './http/corrections.controller';
import { PortfolioController } from './http/portfolio.controller';
import { ExportsController } from './http/exports.controller';
import { SubmittalsErrorInterceptor } from './http/submittals-error.interceptor';
import { UpdatesController } from './http/updates.controller';
import { SubmittalsController } from './http/submittals.controller';
import { PgLogLock } from './infrastructure/pg-log-lock';
import { PgLogVersionReader } from './infrastructure/pg-log-version.reader';
import { PgRegisterIndexStore } from './infrastructure/pg-register-index.store';
import { PrismaLogFileReader } from './infrastructure/prisma-log-file.reader';
import { PrismaLogRowWriter } from './infrastructure/prisma-log-row.writer';
import { PrismaCorrectionRepository } from './infrastructure/prisma-correction.repository';
import { PrismaSubmittalsProjectPurge } from './infrastructure/prisma-project-purge';
import { PrismaReclassifyStore } from './infrastructure/prisma-reclassify.store';
import { PrismaRowRepository } from './infrastructure/prisma-row.repository';
import {
  PrismaAuditTrail,
  PrismaCommentRepository,
  PrismaUnitOfWork,
} from './infrastructure/prisma-support.repositories';
import { PrismaSubmittalChangeStore } from './infrastructure/prisma-submittal-change.store';
import { PrismaSubmittalLookup } from './infrastructure/prisma-submittal-lookup';
import { ProjectSettingsAdapter } from './infrastructure/project-settings.adapter';

/**
 * Bounded context `submittals` (docs/02 §3). Owner: backend-engineer (be-submittals).
 * SD + MS rows (unified + legacy), revisions, Technical Manager corrections (ADR-0012), comments. No row or revision
 * creation: rows arrive only through `SubmittalLog` (called by `importing` in the sync transaction).
 */
@Module({
  imports: [ProjectsModule, FilesModule],
  controllers: [UpdatesController, SubmittalsController, CorrectionsController, CorrectionListsController, ExportsController, PortfolioController],
  providers: [
    SubmittalsErrorInterceptor,
    RowViewLoader,
    EvaluatedLogs,
    { provide: LogCache, useFactory: () => new LogCache() },
    { provide: LOG_VERSION_READER, useClass: PgLogVersionReader },
    ReadModelRefresher,
    // The register index (ADR-0029): written with every log write, kept fresh by a guard and a scan job.
    PgRegisterIndexStore,
    { provide: REGISTER_INDEX_STORE, useExisting: PgRegisterIndexStore },
    { provide: REGISTER_INDEX_READER, useExisting: PgRegisterIndexStore },
    RegisterIndexer,
    RegisterFreshness,
    RegisterPages,
    // The KPI digest per log (ADR-0030): written by RegisterIndexer, read by `reporting` through SubmittalReports.
    KpiDigests,
    RegisterIndexJobsRegistration,
    RebuildRegisterIndexService,
    { provide: RebuildRegisterIndex, useExisting: RebuildRegisterIndexService },
    ReclassifyLog,
    FindLogsToReclassify,
    ReclassifyJobsRegistration,
    { provide: RECLASSIFY_STORE, useClass: PrismaReclassifyStore },
    CorrectionReconciler,
    ListSubmittals,
    GetSubmittal,
    GetRevisionHistory,
    GetSubmittalHistory,
    GetProjectUpdates,
    GetPortfolioUpdates,
    GetDataChecks,
    ExportRegister,
    { provide: LOG_FILE_READER, useClass: PrismaLogFileReader },
    ListComments,
    AddComment,
    CreateCorrectionUseCase,
    CorrectionDecisions,
    ListCorrections,
    ExportCorrections,
    ListRowCorrections,
    GetFilterOptions,
    ListPortfolioSubmittals,
    SubmittalReportsService,
    { provide: SubmittalReports, useExisting: SubmittalReportsService },
    LoadLogRows,
    ApplySync,
    RetireLegacyRows,
    LastRetiredLegacy,
    RestoreLegacyRows,
    PurgeFileRows,
    CountFileRows,
    SubmittalLogService,
    { provide: SubmittalLog, useExisting: SubmittalLogService },
    { provide: ROW_REPOSITORY, useClass: PrismaRowRepository },
    { provide: LOG_ROW_WRITER, useClass: PrismaLogRowWriter },
    { provide: LOG_LOCK, useClass: PgLogLock },
    { provide: SUBMITTAL_CHANGE_STORE, useClass: PrismaSubmittalChangeStore },
    { provide: CORRECTION_REPOSITORY, useClass: PrismaCorrectionRepository },
    { provide: COMMENT_REPOSITORY, useClass: PrismaCommentRepository },
    { provide: AUDIT_TRAIL, useClass: PrismaAuditTrail },
    { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
    { provide: PROJECT_SETTINGS_READER, useClass: ProjectSettingsAdapter },
    { provide: SubmittalLookup, useClass: PrismaSubmittalLookup },
    { provide: SubmittalsProjectPurge, useClass: PrismaSubmittalsProjectPurge },
  ],
  exports: [SubmittalLog, SubmittalReports, SubmittalLookup, SubmittalsProjectPurge],
})
export class SubmittalsModule {}
