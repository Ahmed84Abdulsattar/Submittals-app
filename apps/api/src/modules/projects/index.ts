/**
 * Public API of `projects`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * - `PROJECT_CONFIG` / `ProjectConfigReader`: `getProjectConfig(projectId)` and `findProjectByCode(code)` for the
 *   modules that apply the rules (submittals, reporting).
 * - `ProjectRegistry`: what the sync side needs (find by code, register a new project, store the file's header and
 *   Lists, may a user see a project).
 * - `PROJECT_IMPORT_OVERVIEW` / `ProjectImportOverviewReader`: a port projects needs and `importing` IMPLEMENTS
 *   (per project: each log's file in use, rows to review, last import) for the admin Projects page (D34).
 * - `ProjectRemoval`: projects' part of the admin project delete (members, Lists, locations, the row); `project-admin`.
 */
export { ProjectsModule } from './projects.module';
export {
  PROJECT_CONFIG,
  PROJECT_IMPORT_OVERVIEW,
  ProjectRegistry,
  type EnsureProjectFromFile,
  type EnsuredProject,
  type ImportedProjectPatch,
  type ProjectConfig,
  type ProjectConfigReader,
  type ProjectFilesOverview,
  type ProjectImportOverviewReader,
  type ProjectRef,
} from './application';
export { ProjectRemoval, type RemovableProject } from './application/project-removal';
/** A `source_files` row as the contract's `SourceFileRef`, for `importing`'s file repository (one mapping, not two). */
export { SOURCE_FILE_WITH_PROFILE, sourceFileRefOf, type SourceFileWithProfile } from './infrastructure/source-file-ref';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { PROJECTS_PROBLEMS } from './http/projects-problems';
