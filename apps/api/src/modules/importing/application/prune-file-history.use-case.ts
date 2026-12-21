import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { JOB_REGISTRY, defineJob, type JobRegistry } from '../../../platform/jobs';
import { fileHistoryCutoff, mayForgetFile, type FileRetentionFacts } from '../domain/file-retention';

/** One replaced or refused file and the facts the rule decides on. */
export interface OldFile extends FileRetentionFacts {
  readonly id: string;
  readonly projectId: string | null;
  readonly logType: string;
  readonly fileName: string;
  /** The source reference (`upload:<key>` or `sp:<item>`). */
  readonly storageRef: string | null;
  /** The file's last change as read: the delete is skipped when it changed since. */
  readonly updatedAt: Date;
}

export interface FileHistory {
  /** SUPERSEDED / REJECTED files last changed before `before`, oldest first. */
  replacedBefore(before: Date): Promise<readonly OldFile[]>;
  /**
   * Deletes the file with its sync runs, holds, row warnings, skipped rows and review rows in one transaction, notes its
   * kept copy for the nightly sweep and audits it. False (nothing deleted) when its log is busy, the file changed or was
   * used again since `cutoff`, or the database refuses (something still points at it).
   */
  forget(file: OldFile, cutoff: Date): Promise<boolean>;
}
export const FILE_HISTORY = Symbol('FILE_HISTORY');

/** More than a night ever brings once the backlog is gone; the rest waits for the next night. */
const MAX_FILES_PER_RUN = 500;

export interface PruneFileHistoryResult {
  readonly deleted: number;
  readonly kept: number;
}

/**
 * Every SharePoint version is a source file of its own (N2, M5), so replaced and refused versions are forgotten after
 * FILE_HISTORY_KEEP_DAYS: the file, its runs and their details. The stored copy of an uploaded file is left to
 * `importing.sweep-uploads`, which deletes it once no file names it any more.
 */
@Injectable()
export class PruneFileHistory {
  constructor(
    @Inject(FILE_HISTORY) private readonly history: FileHistory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(): Promise<PruneFileHistoryResult> {
    const cutoff = fileHistoryCutoff(this.clock.now());
    const candidates = await this.history.replacedBefore(cutoff);
    const forgettable = candidates.filter((file) => mayForgetFile(file, cutoff)).slice(0, MAX_FILES_PER_RUN);
    let deleted = 0;
    for (const file of forgettable) {
      if (await this.history.forget(file, cutoff)) deleted += 1;
    }
    return { deleted, kept: candidates.length - deleted };
  }
}

export const PruneFileHistoryJob = defineJob<Record<string, never>>('importing.prune-file-history', {
  concurrency: 'one-waiting-one-active',
});
/** After the run details (03:10) and before the next sweep of kept copies (02:40 the next night). */
const PRUNE_CRON = '25 3 * * *';

@Injectable()
export class PruneFileHistoryRegistration implements OnModuleInit {
  private readonly logger = new Logger('PruneFileHistory');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(PruneFileHistory) private readonly prune: PruneFileHistory,
  ) {}

  onModuleInit(): void {
    this.registry.handle(PruneFileHistoryJob, async () => {
      const { deleted } = await this.prune.execute();
      if (deleted > 0) this.logger.log(`${deleted} replaced or refused files forgotten`);
    });
    this.registry.schedule(PruneFileHistoryJob, PRUNE_CRON, {});
  }
}
