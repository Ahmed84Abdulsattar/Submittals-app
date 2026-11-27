import { Inject, Injectable } from '@nestjs/common';
import { LOG_TYPES, type LogType } from '@innovo/domain';
import { RUN_LOCK, type RunLock } from './ports';

/** What deleting a project removes from importing. */
export interface ImportingProjectCounts {
  /** Source files of the project, every status (in use, replaced, undone, waiting, refused). */
  readonly files: number;
  readonly reviewRows: number;
}

/** Project whose import data is purged; legacy mapping profiles are keyed by its Project Code. */
export interface PurgedProject {
  readonly id: string;
  readonly code: string;
}

/** Importing's tables of one project (port, Prisma adapter). Runs inside the caller's transaction. */
export interface ImportProjectData {
  countsOf(projectId: string): Promise<ImportingProjectCounts>;
  /** Review rows, sync runs (holds, warnings, skipped rows), source files, the project's legacy profiles. */
  purge(project: PurgedProject): Promise<{ readonly storageKeys: readonly string[] }>;
}
export const IMPORT_PROJECT_DATA = Symbol('IMPORT_PROJECT_DATA');

/** The run lock of one project + log, as `RunApplier` takes it for an existing project. */
export const syncLockKey = (projectId: string, logType: LogType): string => `${projectId}:${logType}`;

/**
 * Importing's part of the admin project delete (`project-admin` orchestrates; public through index.ts). Every call
 * runs inside the caller's transaction. `purge` returns the storage keys of the kept log files, which the caller
 * removes after the commit.
 */
@Injectable()
export class ImportingProjectPurge {
  constructor(
    @Inject(RUN_LOCK) private readonly locks: RunLock,
    @Inject(IMPORT_PROJECT_DATA) private readonly data: ImportProjectData,
  ) {}

  /**
   * True when a sync of the project holds its run lock. Otherwise this transaction now holds the locks of every log
   * until it ends, so no sync of the project can start before the delete commits.
   */
  async isSyncRunning(projectId: string): Promise<boolean> {
    for (const logType of LOG_TYPES) {
      if (!(await this.locks.tryAcquire(syncLockKey(projectId, logType)))) return true;
    }
    return false;
  }

  countsOf(projectId: string): Promise<ImportingProjectCounts> {
    return this.data.countsOf(projectId);
  }

  purge(project: PurgedProject): Promise<{ readonly storageKeys: readonly string[] }> {
    return this.data.purge(project);
  }
}
