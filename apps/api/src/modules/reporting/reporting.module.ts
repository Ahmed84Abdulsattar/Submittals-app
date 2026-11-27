import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity';
import { ImportingModule } from '../importing';
import { ProjectsModule } from '../projects';
import { SubmittalsModule } from '../submittals';
import { CloseMonth, ClosePortfolioMonth, RecloseMonth } from './application/close-month';
import { ExportSnapshot } from './application/export-snapshot';
import { GetPortfolioKpis, GetProjectKpis } from './application/get-kpis';
import { GetPortfolioSnapshot } from './application/get-portfolio-snapshot';
import { ListMonths } from './application/list-months';
import { MonthCloser } from './application/month-closer';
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
import {
  GetSubcontractorDirectory,
  GetSubcontractorProfile,
  SubcontractorScope,
} from './application/subcontractors';
import { ExportsController } from './http/exports.controller';
import { KpisController } from './http/kpis.controller';
import { MonthsController } from './http/months.controller';
import { PortfolioSnapshotsController } from './http/portfolio-snapshots.controller';
import { SnapshotsController } from './http/snapshots.controller';
import { SubcontractorsController } from './http/subcontractors.controller';
import { ProjectDirectoryAdapter } from './infrastructure/project-directory.adapter';
import { PrismaReportingProjectPurge } from './infrastructure/prisma-project-purge';
import { PrismaSnapshotStore } from './infrastructure/prisma-snapshot.store';
import { SourceFilesAdapter, UserNamesAdapter } from './infrastructure/identity-and-files.adapters';
import { SubmittalReaderAdapter } from './infrastructure/submittal-reader.adapter';

/**
 * Bounded context `reporting` (docs/02 §3). Owner: backend-engineer (be-reporting).
 * KPIs, monthly progress and the subcontractor drill-down (D42) of ONE log type at a time (D40; every rule from
 * @innovo/domain, computed on effective rows), frozen month-end snapshots per log type incl. As Built
 * (ADR-0010: admin-only close and re-close, every version kept), exports and the months awaiting close (D62: shown in the
 * app, no e-mail). Exports `GetProjectKpis`, `GetPortfolioKpis` and `ReportingProjectPurge` (see index.ts).
 */
@Module({
  imports: [ProjectsModule, SubmittalsModule, IdentityModule, ImportingModule],
  controllers: [
    KpisController,
    SnapshotsController,
    MonthsController,
    PortfolioSnapshotsController,
    ExportsController,
    SubcontractorsController,
  ],
  providers: [
    { provide: PROJECT_DIRECTORY, useClass: ProjectDirectoryAdapter },
    { provide: SUBMITTAL_READER, useClass: SubmittalReaderAdapter },
    { provide: SOURCE_FILE_DIRECTORY, useClass: SourceFilesAdapter },
    { provide: USER_DIRECTORY, useClass: UserNamesAdapter },
    { provide: SNAPSHOT_STORE, useClass: PrismaSnapshotStore },
    { provide: ReportingProjectPurge, useClass: PrismaReportingProjectPurge },
    MonthCloser,
    GetProjectKpis,
    GetPortfolioKpis,
    ListMonths,
    GetSnapshot,
    ListSnapshotVersions,
    ListSnapshotRows,
    CloseMonth,
    RecloseMonth,
    ClosePortfolioMonth,
    GetPortfolioSnapshot,
    ExportSnapshot,
    ListMonthsAwaitingClose,
    SubcontractorScope,
    GetSubcontractorDirectory,
    GetSubcontractorProfile,
  ],
  exports: [GetProjectKpis, GetPortfolioKpis, ReportingProjectPurge],
})
export class ReportingModule {}
