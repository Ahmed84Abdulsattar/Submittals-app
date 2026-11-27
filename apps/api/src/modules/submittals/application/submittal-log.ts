import type { LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import type { SyncScope } from './ports';
import {
  ApplySync,
  LoadLogRows,
  CountFileRows,
  PurgeFileRows,
  RetireLegacyRows,
  type ApplySyncInput,
  type ApplySyncResult,
  type LoadedLogRow,
} from './sync-log';

/**
 * The write side of the register that `importing` calls during a sync (docs/02 section 3, ADR-0007 section 7). Inject
 * `SubmittalLog` (an abstract class: type and token in one). Every method joins the caller's database transaction.
 *
 * Order in a sync transaction: `loadRows` (to plan and detect holds), then `applySync` (or, for a LEGACY_SWITCH
 * confirmation, `retireLegacyRows` then `applySync`); after the commit, `announce`.
 */
export abstract class SubmittalLog {
  /** Stored rows of a scope (live and soft-removed, not retired), as the importer's `planSync` wants them. */
  abstract loadRows(scope: SyncScope): Promise<LoadedLogRow[]>;
  /** Makes the rows of the scope equal to the file; reconciles corrections; rebuilds the computed columns. */
  abstract applySync(input: ApplySyncInput): Promise<ApplySyncResult>;
  /** Retires the live legacy rows of a project + log type; returns how many. */
  abstract retireLegacyRows(projectId: string, logType: LogType, syncRunId: string): Promise<number>;
  /** D32: what a purge of the file would remove (for the delete preview). */
  abstract countFileRows(fileId: string): Promise<{ readonly submittals: number; readonly corrections: number; readonly comments: number; readonly attachments: number }>;
  /** D32: removes every row of a file for good (with its corrections, comments, attachment records); returns how many rows. */
  abstract purgeFileRows(fileId: string): Promise<number>;
  /** Publishes the correction conflicts a sync raised. Call it after the sync's transaction committed. */
  abstract announce(
    input: { readonly projectId: string; readonly syncRunId: string },
    result: ApplySyncResult,
  ): Promise<void>;
}

@Injectable()
export class SubmittalLogService extends SubmittalLog {
  constructor(
    @Inject(LoadLogRows) private readonly load: LoadLogRows,
    @Inject(ApplySync) private readonly apply: ApplySync,
    @Inject(RetireLegacyRows) private readonly retire: RetireLegacyRows,
    @Inject(PurgeFileRows) private readonly purge: PurgeFileRows,
    @Inject(CountFileRows) private readonly count: CountFileRows,
  ) {
    super();
  }

  loadRows(scope: SyncScope): Promise<LoadedLogRow[]> {
    return this.load.execute(scope);
  }

  applySync(input: ApplySyncInput): Promise<ApplySyncResult> {
    return this.apply.execute(input);
  }

  retireLegacyRows(projectId: string, logType: LogType, syncRunId: string): Promise<number> {
    return this.retire.execute(projectId, logType, syncRunId);
  }

  countFileRows(fileId: string) {
    return this.count.execute(fileId);
  }

  purgeFileRows(fileId: string): Promise<number> {
    return this.purge.execute(fileId);
  }

  announce(
    input: { readonly projectId: string; readonly syncRunId: string },
    result: ApplySyncResult,
  ): Promise<void> {
    return this.apply.announce(input, result);
  }
}
