import type { LogType } from '@innovo/domain';

/** What the sync job carries: one SharePoint file version, as `SourceFileChanged` announced it. */
export type SharePointVersion = {
  readonly sourceFileRef: string;
  readonly logType: LogType;
  readonly eTag: string;
  readonly fileName: string;
  readonly folderPath: string;
  /** ISO 8601 UTC. */
  readonly lastModifiedAt: string;
  /** As SharePoint reports it; null (or absent in a job queued by an older version) when unknown. */
  readonly sizeBytes: number | null;
};
