/**
 * Public API of `importing`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * Other modules never call the pipeline: they react to its events (`LogSynced` refreshes reporting's read models,
 * `SyncFailed` / `SyncHeld` have no subscriber: admins see failed and held syncs on GET /imports/attention, D62). The pipeline is started by an upload (HTTP), a manual sync (HTTP) or a
 * SharePoint file version (`SourceFileChanged` -> the `importing.sync-file` job).
 * `ImportingProjectPurge`: importing's part of the admin project delete (`project-admin`), incl. `isSyncRunning`.
 */
export { ImportingModule } from './importing.module';
export {
  LogSynced,
  SyncFailed,
  SyncHeld,
  type LogSyncedPayload,
  type SyncFailedPayload,
  type SyncHeldPayload,
} from './application/events';
export { ActiveSourceFiles, type ActiveSourceFile } from './application/active-source-files';
export { ProjectImportOverview, type ProjectImportSummary, type LogFileOverview } from './application/project-import-overview';
export { ImportingProjectPurge, type ImportingProjectCounts, type PurgedProject } from './application/project-purge';
