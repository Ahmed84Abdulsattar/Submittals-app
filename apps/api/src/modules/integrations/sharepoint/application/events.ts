import type { LogType } from '@innovo/domain';
import { defineEvent } from '../../../../platform/events';

/**
 * Published events of `integrations/sharepoint` (ADR-0009, ADR-0014). Owner: data-engineer. Payloads may gain
 * fields (additive); renaming or removing a field needs the architect's approval.
 */

/** A watched file has a new version (Graph delta + eTag) or was uploaded by hand. Starts the sync (docs/02 §6). */
export type SourceFileChangedPayload = {
  /** Opaque reference that SourceFilesPort.download understands. */
  readonly sourceFileRef: string;
  /** From the watched folder (SharePoint) or the upload form; the project comes from cell C4 later. */
  readonly logType: LogType;
  readonly eTag: string;
  /** File name and watched folder path (SharePoint); the upload form's file name for uploads. */
  readonly fileName: string;
  readonly folderPath: string;
  /** ISO 8601 UTC: the file's last-saved time ("Overdue Days as of ..."). */
  readonly lastModifiedAt: string;
  /** As SharePoint reports it, before the download; null when unknown. */
  readonly sizeBytes: number | null;
  readonly origin: 'sharepoint' | 'upload';
  /** User id for uploads, null for SharePoint. */
  readonly uploadedBy: string | null;
};

/** Files that left the watched folders since the last poll (deleted, moved or renamed); most ids may be unknown to the app. */
export type SourceFilesGonePayload = {
  readonly itemIds: string[];
  /**
   * Set after a complete listing of every watched folder (the first poll, an expired delta link, the daily listing): the
   * logs it found and when it started (ISO). Every item the app knows that is not among them left the folders too.
   */
  readonly listed?: { readonly itemIds: string[]; readonly at: string };
};

export const SourceFilesGone = defineEvent<SourceFilesGonePayload>('integrations/sharepoint.SourceFilesGone');
export const SourceFileChanged = defineEvent<SourceFileChangedPayload>('integrations/sharepoint.SourceFileChanged');
