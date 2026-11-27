import { Module } from '@nestjs/common';
import { FilesModule } from '../files';
import { ImportingModule } from '../importing';
import { IssuesModule } from '../issues';
import { LessonsModule } from '../lessons';
import { ProjectsModule } from '../projects';
import { ReportingModule } from '../reporting';
import { SubmittalsModule } from '../submittals';
import { DeleteProject, PreviewProjectDeletion } from './application/delete-project';
import { AFTER_DELETION, DELETION_AUDIT, PURGE_TRANSACTION } from './application/ports';
import { ProjectParts } from './application/project-parts';
import { ProjectAdminController } from './http/project-admin.controller';
import { PrismaDeletionAudit, PrismaPurgeTransaction, StorageAfterDeletion } from './infrastructure/purge-adapters';

/**
 * Bounded context `project-admin` (docs/02 §3). Owner: be-core.
 * Admin project delete: orchestrates the purge port of every module that owns project data (each deletes its own
 * rows) in ONE purge transaction, keeps the audit entry, then removes the stored bytes through files' StoragePort.
 */
@Module({
  imports: [ProjectsModule, ImportingModule, SubmittalsModule, ReportingModule, IssuesModule, LessonsModule, FilesModule],
  controllers: [ProjectAdminController],
  providers: [
    ProjectParts,
    PreviewProjectDeletion,
    DeleteProject,
    { provide: PURGE_TRANSACTION, useClass: PrismaPurgeTransaction },
    { provide: DELETION_AUDIT, useClass: PrismaDeletionAudit },
    { provide: AFTER_DELETION, useClass: StorageAfterDeletion },
  ],
})
export class ProjectAdminModule {}
