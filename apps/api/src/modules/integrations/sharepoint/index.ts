/**
 * Public API of `integrations/sharepoint`: the ONLY file other modules may import (CONTRIBUTING.md §4.2, dependency-cruiser).
 * `SOURCE_FILES` / `SourceFilesPort`: where log files come from (Graph delta polling, manual upload bytes);
 * `RegisterUpload`: keeps an uploaded file and returns its reference; `CheckSharePointConnection` /
 * `commandLineSharePointCheck`: the go-live connection check (D58); `uploadStorageKey`: the StoragePort key behind
 * an `upload:` reference (the project delete removes those bytes); `UPLOAD_NOTE_PREFIX`: the notes about kept uploads.
 * `SourceFileChanged`: a watched file has a new version; `SourceFilesGone`: files left the watched folders. `SourceFileTooLargeError`: `download` refused a file above the limit.
 */
export { SharePointModule } from './sharepoint.module';
export { SourceFileChanged, SourceFilesGone, type SourceFileChangedPayload, type SourceFilesGonePayload } from './application/events';
export { SOURCE_FILES, type SourceFilesPort } from './application/ports';
export { SourceFileTooLargeError } from './domain/errors';
export { RegisterUpload, type RegisteredUpload } from './application/register-upload.use-case';
export { CheckSharePointConnection, type SharePointCheckReport } from './application/check-connection.use-case';
export type { CheckStep } from './domain/connection-check';
export { commandLineSharePointCheck } from './infrastructure/command-line-check';
export {
  UPLOAD_NOTE_PREFIX,
  UPLOAD_STORAGE_PREFIX,
  parseSourceRef,
  sharepointRef,
  uploadRef,
  uploadStorageKey,
  type SourceRef,
} from './domain/source-ref';
/** How this module's domain errors are answered over HTTP (registered with the problem filter by the composition root). */
export { SHAREPOINT_PROBLEMS } from './http/sharepoint-problems';
