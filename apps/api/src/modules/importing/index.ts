/**
 * Public API of `importing`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * Other modules never call the pipeline, and it publishes no events: a sync refreshes the read models in its own
 * transaction, and admins see failed and held syncs on GET /imports/attention (D62). The pipeline is started by an upload
 * (HTTP), a manual sync (HTTP) or a SharePoint file version (`SourceFileChanged` -> the `importing.sync-file` job).
 * `ImportingProjectPurge`: importing's part of the admin project delete (`project-admin`), incl. `isSyncRunning`.
 */
export { ImportingModule } from './importing.module';
export { ActiveSourceFiles, type ActiveSourceFile } from './application/active-source-files';
export { ProjectImportOverview, type ProjectImportSummary, type LogFileOverview } from './application/project-import-overview';
export { ImportingProjectPurge, type ImportingProjectCounts, type PurgedProject } from './application/project-purge';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { IMPORTING_PROBLEMS } from './http/importing-problems';
