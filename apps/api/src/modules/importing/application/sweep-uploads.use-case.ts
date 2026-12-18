import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { JOB_REGISTRY, defineJob, type JobRegistry } from '../../../platform/jobs';

/** An analysed upload can be imported for 24 hours; twice that leaves no doubt that nobody will. */
const KEEP_HOURS = 48;
const HOUR_MS = 3_600_000;

/** The note made when a copy of a log file was kept: its own id and the reference of the copy. */
export interface UploadNote {
  readonly id: string;
  /** Null when the note cannot be read: nothing is deleted for it. */
  readonly ref: string | null;
}

/** The kept copies of log files (never attachments or photos, which have no such note) and who still needs them. */
export interface KeptUploads {
  /** Notes last written before `before`, oldest first (a bounded number). */
  notedBefore(before: Date): Promise<readonly UploadNote[]>;
  /** Of these references, the ones a file of a project, or a note written since `since`, names. */
  inUse(refs: readonly string[], since: Date): Promise<ReadonlySet<string>>;
  /** Deletes the stored bytes; a copy that is already gone is fine. */
  deleteCopy(ref: string): Promise<void>;
  forget(noteId: string): Promise<void>;
}
export const KEPT_UPLOADS = Symbol('KEPT_UPLOADS');

export interface SweepResult {
  readonly deleted: number;
  readonly kept: number;
  readonly failed: number;
}

/**
 * Deletes the copies of log files that were kept and then never used: an analysed upload nobody imported, a file whose
 * import failed. Only a copy the app noted when it kept it is ever looked at, and one that anything refers to stays.
 */
@Injectable()
export class SweepUploads {
  private readonly logger = new Logger('SweepUploads');

  constructor(
    @Inject(KEPT_UPLOADS) private readonly uploads: KeptUploads,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(): Promise<SweepResult> {
    const before = new Date(this.clock.now().getTime() - KEEP_HOURS * HOUR_MS);
    const notes = await this.uploads.notedBefore(before);
    if (notes.length === 0) return { deleted: 0, kept: 0, failed: 0 };
    const inUse = await this.uploads.inUse(notes.flatMap((n) => n.ref ?? []), before);
    let deleted = 0;
    let failed = 0;
    for (const { id, ref } of notes) {
      const unused = ref !== null && !inUse.has(ref);
      try {
        if (unused) await this.uploads.deleteCopy(ref);
        await this.uploads.forget(id);
        if (unused) deleted += 1;
      } catch (error) {
        // The note stays, so the next night tries again.
        failed += 1;
        this.logger.error(`The unused copy ${ref ?? id} could not be deleted`, error instanceof Error ? error.stack : String(error));
      }
    }
    return { deleted, kept: notes.length - deleted - failed, failed };
  }
}

export const SweepUploadsJob = defineJob<Record<string, never>>('importing.sweep-uploads', { concurrency: 'one-waiting-one-active' });

/** At night; the hour is not a business rule, so the cron's time zone does not matter. */
const SWEEP_CRON = '40 2 * * *';

@Injectable()
export class SweepUploadsRegistration implements OnModuleInit {
  private readonly logger = new Logger('SweepUploads');

  constructor(
    @Inject(JOB_REGISTRY) private readonly registry: JobRegistry,
    @Inject(SweepUploads) private readonly sweep: SweepUploads,
  ) {}

  onModuleInit(): void {
    this.registry.handle(SweepUploadsJob, async () => {
      const { deleted } = await this.sweep.execute();
      if (deleted > 0) this.logger.log(`${deleted} unused file copies deleted`);
    });
    this.registry.schedule(SweepUploadsJob, SWEEP_CRON, {});
  }
}
