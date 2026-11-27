import type { SyncRun } from '@innovo/contracts';
import type { LogType } from '@innovo/domain';
import type { Actor, FileOrigin } from './ports';
import type { LegacyMapping } from '@innovo/importer';
import type { SharePointMeta } from './run-context';

/** How a legacy file is read: a registered profile, or a column mapping (saved, detected or confirmed). */
export interface LegacyRequest {
  readonly profileId: string | null;
  readonly mapping: LegacyMapping | null;
  readonly replacesFileId: string | null;
}

/** One file version to read and apply (an upload, a SharePoint version, a manual re-sync, a legacy upload). */
export interface SyncRequest {
  readonly actor: Actor;
  /** Target project (upload route with a project id, legacy upload); null = find it from the file's Project Code (C4). */
  readonly projectId: string | null;
  readonly fileName: string;
  readonly bytes: Uint8Array;
  /** Expected log type (upload form); null = whichever the sheet says. */
  readonly logType: LogType | null;
  readonly dryRun: boolean;
  readonly trigger: SyncRun['trigger'];
  readonly origin: FileOrigin;
  /** Apply even when these exact bytes were applied before (a manual re-sync reports "unchanged" rows). */
  readonly force: boolean;
  /** A manual trigger refuses to wait for a running sync. */
  readonly failIfBusy: boolean;
  readonly sharepoint: SharePointMeta | null;
  /** The uploader's explicit Import is the confirmation (D30): every hold but LEGACY_SWITCH is applied without waiting. */
  readonly ownUpload?: boolean;
  /** The project was created by this import (recorded on the run). */
  readonly createdProject?: boolean;
  /** Legacy upload: the profile the admin chose and the earlier legacy file this one replaces. */
  readonly legacy: LegacyRequest | null;
}

export interface SyncOutcome {
  readonly run: SyncRun;
  /** The same file bytes were applied before: the previous run is returned, nothing changed. */
  readonly reused: boolean;
  /** Set when the whole file was refused (HTTP 422 IMPORT_FILE_INVALID); the last good data is untouched. */
  readonly rejection: { readonly code: string; readonly message: string } | null;
}
