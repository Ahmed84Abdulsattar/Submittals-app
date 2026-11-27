import { Module } from '@nestjs/common';
import { PROJECT_ACCESS } from '../../common';
import { FilesModule } from '../files';
import { IdentityModule } from '../identity';
import {
  ApproveProject,
  CreateProject,
  GetProject,
  GetReferenceLists,
  ListAdminProjects,
  UpdateProject,
  ListProjects,
  PROJECTS_AUDIT_TRAIL,
  PROJECTS_UNIT_OF_WORK,
  PROJECT_FIGURES,
  PROJECT_FILES_READER,
  PROJECT_REPOSITORY,
  PROJECT_CONFIG,
  PROJECT_IMPORT_STORE,
  IMPORT_OVERVIEW_READER,
  ProjectAssembler,
  ProjectConfigService,
  ProjectRegistry,
  ProjectRegistryService,
  REFERENCE_READER,
  ReplaceProjectMembers,
} from './application';
import { GetProjectImage } from './application/get-project-image';
import { IMAGE_RENDERER, PROJECT_IMAGE_BYTES, PROJECT_IMAGE_REPOSITORY } from './application/project-image-ports';
import { RemoveProjectImage, SetProjectImage, SetProjectImageFocus } from './application/project-image-use-cases';
import { ProjectRemoval } from './application/project-removal';
import { ProjectImageController } from './http/project-image.controller';
import { ProjectsController } from './http/projects.controller';
import { PrismaProjectsAuditTrail, PrismaProjectsUnitOfWork } from './infrastructure/audit-and-unit-of-work';
import { ImportOverviewBridge } from './infrastructure/import-overview.bridge';
import { PrismaProjectImportStore } from './infrastructure/prisma-project-import.store';
import { PrismaProjectFigures } from './infrastructure/prisma-project-figures';
import { PrismaProjectFilesReader } from './infrastructure/prisma-project-files.reader';
import { PrismaProjectRemoval } from './infrastructure/prisma-project-removal';
import { PrismaProjectRepository } from './infrastructure/prisma-project.repository';
import { PrismaReferenceReader } from './infrastructure/prisma-reference.reader';
import { PrismaProjectImageRepository } from './infrastructure/prisma-project-image.repository';
import { PrismaProjectAccess } from './infrastructure/project-access';
import { SharpImageRenderer } from './infrastructure/sharp-image-renderer';
import { StorageProjectImageBytes } from './infrastructure/storage-project-image-bytes';

/**
 * Bounded context `projects` (docs/02 §3). Owner: be-core.
 * Project header (code from cell C4), review days, rejection target, reference lists, pending to active approval and
 * the member assignment, the project photo (D43, ADR-0016: re-encoded by sharp, bytes behind files' StoragePort).
 * Implements the `PROJECT_ACCESS` port of src/common (admins any project, members ACTIVE projects, PENDING admins only).
 */
@Module({
  imports: [IdentityModule, FilesModule],
  controllers: [ProjectsController, ProjectImageController],
  providers: [
    ProjectAssembler,
    ListProjects,
    GetProject,
    GetReferenceLists,
    ApproveProject,
    CreateProject,
    ReplaceProjectMembers,
    ListAdminProjects,
    UpdateProject,
    PrismaProjectRepository,
    { provide: PROJECT_REPOSITORY, useExisting: PrismaProjectRepository },
    { provide: PROJECT_IMPORT_STORE, useClass: PrismaProjectImportStore },
    { provide: PROJECT_CONFIG, useClass: ProjectConfigService },
    { provide: ProjectRegistry, useClass: ProjectRegistryService },
    { provide: IMPORT_OVERVIEW_READER, useClass: ImportOverviewBridge },
    { provide: PROJECT_FILES_READER, useClass: PrismaProjectFilesReader },
    { provide: REFERENCE_READER, useClass: PrismaReferenceReader },
    { provide: PROJECT_FIGURES, useClass: PrismaProjectFigures },
    { provide: PROJECTS_AUDIT_TRAIL, useClass: PrismaProjectsAuditTrail },
    { provide: PROJECTS_UNIT_OF_WORK, useClass: PrismaProjectsUnitOfWork },
    { provide: PROJECT_ACCESS, useClass: PrismaProjectAccess },
    { provide: ProjectRemoval, useClass: PrismaProjectRemoval },
    { provide: PROJECT_IMAGE_REPOSITORY, useClass: PrismaProjectImageRepository },
    { provide: PROJECT_IMAGE_BYTES, useClass: StorageProjectImageBytes },
    { provide: IMAGE_RENDERER, useClass: SharpImageRenderer },
    GetProjectImage,
    SetProjectImage,
    SetProjectImageFocus,
    RemoveProjectImage,
  ],
  exports: [PROJECT_ACCESS, PROJECT_CONFIG, ProjectRegistry, ProjectRemoval],
})
export class ProjectsModule {}
