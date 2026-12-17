import type { SyncCounts, SyncRun } from '@innovo/contracts';
import type { DashboardFigures, LogType } from '@innovo/domain';
import type { RunStatus } from '../domain/run-status';
import type { StoredFile } from './ports';

/** What the Files pages read (D32): files with their project, uploader and the newest real (not dry) run. Read-only port. */

export interface PersonRef {
  readonly id: string;
  readonly name: string;
}

export interface FileLastRun {
  readonly id: string;
  readonly status: RunStatus;
  readonly counts: SyncCounts;
  readonly rejectReason: SyncRun['rejectReason'];
  /** Why the run waits for a decision (empty for a run that never waited). */
  readonly holds: SyncRun['holds'];
  readonly startedAt: string;
  readonly finishedAt: string | null;
}

export interface FileEntry {
  readonly file: StoredFile;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly uploadedBy: PersonRef | null;
  /** ISO: when the file first reached the app. */
  readonly uploadedAt: string;
  readonly undoneAt: string | null;
  /** ISO: when the app noticed that the file left its watched SharePoint folder; null while it is there. */
  readonly missingSince: string | null;
  readonly projectArchived: boolean;
  readonly dashboardFigures: DashboardFigures | null;
  readonly lastRun: FileLastRun | null;
}

export interface FileFilter {
  readonly projectId?: string | undefined;
  readonly logType?: LogType | undefined;
  readonly uploadedBy?: string | undefined;
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
}

/** One time the file was read: the run and who started it (null: the scheduled sync). */
export interface FileHistoryEntry {
  readonly run: SyncRun;
  readonly by: PersonRef | null;
}

export interface FileCatalog {
  /** Newest first; files that only ever had dry runs are not listed. */
  list(filter: FileFilter): Promise<FileEntry[]>;
  get(fileId: string): Promise<FileEntry | null>;
  history(fileId: string): Promise<FileHistoryEntry[]>;
}
export const FILE_CATALOG = Symbol('FILE_CATALOG');
