import { FilesModule } from './modules/files';
import { IdeasModule } from './modules/ideas';
import { IdentityModule } from './modules/identity';
import { ImportingModule } from './modules/importing';
import { SharePointModule } from './modules/integrations/sharepoint';
import { IssuesModule } from './modules/issues';
import { LessonsModule } from './modules/lessons';
import { ProjectAdminModule } from './modules/project-admin';
import { ProjectsModule } from './modules/projects';
import { ReportingModule } from './modules/reporting';
import { SubcontractorsModule } from './modules/subcontractors';
import { SubmittalsModule } from './modules/submittals';

/**
 * Every bounded context of docs/02 §3. The API and the worker load the same list (ADR-0014): a module registers its
 * job handlers in both, and only the worker consumes them. Add a new module here and in docs/02 §3.
 */
export const FEATURE_MODULES = [
  IdentityModule,
  ProjectsModule,
  SubcontractorsModule,
  SubmittalsModule,
  FilesModule,
  IssuesModule,
  LessonsModule,
  IdeasModule,
  ReportingModule,
  ImportingModule,
  SharePointModule,
  ProjectAdminModule,
] as const;

/** Modules that implement the ports of src/common (SESSION_STORE, PROJECT_ACCESS). */
export const EDGE_PORT_MODULES = [IdentityModule, ProjectsModule] as const;
