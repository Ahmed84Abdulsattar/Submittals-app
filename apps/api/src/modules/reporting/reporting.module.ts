import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity';
import { ImportingModule } from '../importing';
import { IssuesModule } from '../issues';
import { ProjectsModule } from '../projects';
import { SubmittalsModule } from '../submittals';
import { CloseBaseline } from './application/close-baseline';
import { CloseMonth, ClosePortfolioMonth, RecloseMonth } from './application/close-month';
import { CloseMonthJobRegistration } from './application/close-month-job';
import { ExportMonthReport } from './application/export-month-report';
import { ExportSnapshot } from './application/export-snapshot';
import { MonthDocuments } from './application/month-documents';
import { MonthReportPdf } from './application/month-report-pdf';
import { BrandedMonthReportPdf } from './infrastructure/pdf/month-report-pdf';
import { GetPortfolioKpis, GetProjectKpis } from './application/get-kpis';
import { GetProjectPackages } from './application/get-packages';
import { GetPortfolioSnapshot } from './application/get-portfolio-snapshot';
import { ListMonths } from './application/list-months';
import { MonthCloser } from './application/month-closer';
import { MonthEndJobRegistration } from './application/month-end-job.registration';
import { GetMonthReport, SaveMonthReport } from './application/month-report';
import { MonthReportFreezer } from './application/month-report-freezer';
import {
  BUSINESS_DAY,
  IMPORT_STATE,
  MONTH_REPORT_STORE,
  REPORTING_UNIT_OF_WORK,
  REPORT_ISSUES,
} from './application/month-report.ports';
import { ListMonthsAwaitingClose } from './application/months-awaiting-close';
import {
  PROJECT_DIRECTORY,
  SNAPSHOT_STORE,
  SOURCE_FILE_DIRECTORY,
  SUBMITTAL_READER,
  USER_DIRECTORY,
} from './application/ports';
import { ReportingProjectPurge } from './application/project-purge';
import { GetSnapshot, ListSnapshotRows, ListSnapshotVersions } from './application/read-snapshots';
import { RunMonthEnd } from './application/run-month-end';
import {
  GetSubcontractorDirectory,
  GetSubcontractorLogs,
  GetSubcontractorProfile,
  SubcontractorScope,
} from './application/subcontractors';
import { ExportsController } from './http/exports.controller';
import { KpisController } from './http/kpis.controller';
import { MonthReportsController } from './http/month-reports.controller';
import { MonthsController } from './http/months.controller';
import { PackagesController } from './http/packages.controller';
import { PortfolioSnapshotsController } from './http/portfolio-snapshots.controller';
import { SnapshotsController } from './http/snapshots.controller';
import { SubcontractorsController } from './http/subcontractors.controller';
import { ConfiguredBusinessDay, ImportStateAdapter, ReportIssuesAdapter } from './infrastructure/month-report.adapters';
import { PrismaMonthReportStore, PrismaReportingUnitOfWork } from './infrastructure/prisma-month-report.store';
import { ProjectDirectoryAdapter } from './infrastructure/project-directory.adapter';
import { PrismaReportingProjectPurge } from './infrastructure/prisma-project-purge';
import { PrismaSnapshotStore } from './infrastructure/prisma-snapshot.store';
import { SourceFilesAdapter, UserNamesAdapter } from './infrastructure/identity-and-files.adapters';
import { SubmittalReaderAdapter } from './infrastructure/submittal-reader.adapter';

/**
 * Bounded context `reporting` (docs/02 §3). Owner: backend-engineer (be-reporting).
 * KPIs, monthly progress and the subcontractor drill-down (D42) of ONE log type at a time (D40; every rule from
 * @innovo/domain, computed on effective rows), frozen month-end snapshots per log type incl. As Built
 * (ADR-0010: closed by an admin, or by the month-end job when a draft is not confirmed in time; every version kept), the
 * written month-end report (A4), exports and the months awaiting close (D62: shown in the app, no e-mail). Exports `GetProjectKpis`, `GetPortfolioKpis` and `ReportingProjectPurge` (see index.ts).
 */
@Module({
  imports: [ProjectsModule, SubmittalsModule, IdentityModule, ImportingModule, IssuesModule],
  controllers: [
    KpisController,
    SnapshotsController,
    MonthsController,
    MonthReportsController,
    PortfolioSnapshotsController,
    ExportsController,
    SubcontractorsController,
    PackagesController,
  ],
  providers: [
    { provide: PROJECT_DIRECTORY, useClass: ProjectDirectoryAdapter },
    { provide: SUBMITTAL_READER, useClass: SubmittalReaderAdapter },
    { provide: SOURCE_FILE_DIRECTORY, useClass: SourceFilesAdapter },
    { provide: USER_DIRECTORY, useClass: UserNamesAdapter },
    { provide: SNAPSHOT_STORE, useClass: PrismaSnapshotStore },
    { provide: MONTH_REPORT_STORE, useClass: PrismaMonthReportStore },
    { provide: REPORTING_UNIT_OF_WORK, useClass: PrismaReportingUnitOfWork },
    { provide: BUSINESS_DAY, useClass: ConfiguredBusinessDay },
    { provide: REPORT_ISSUES, useClass: ReportIssuesAdapter },
    { provide: IMPORT_STATE, useClass: ImportStateAdapter },
    { provide: ReportingProjectPurge, useClass: PrismaReportingProjectPurge },
    MonthReportFreezer,
    MonthCloser,
    GetMonthReport,
    SaveMonthReport,
    RunMonthEnd,
    MonthEndJobRegistration,
    CloseMonthJobRegistration,
    GetProjectKpis,
    GetPortfolioKpis,
    GetProjectPackages,
    ListMonths,
    GetSnapshot,
    ListSnapshotVersions,
    ListSnapshotRows,
    CloseBaseline,
    CloseMonth,
    RecloseMonth,
    ClosePortfolioMonth,
    GetPortfolioSnapshot,
    MonthDocuments,
    ExportSnapshot,
    ExportMonthReport,
    { provide: MonthReportPdf, useClass: BrandedMonthReportPdf },
    ListMonthsAwaitingClose,
    SubcontractorScope,
    GetSubcontractorDirectory,
    GetSubcontractorLogs,
    GetSubcontractorProfile,
  ],
  exports: [GetProjectKpis, GetPortfolioKpis, ReportingProjectPurge],
})
export class ReportingModule {}
