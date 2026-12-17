import { MAX_HISTORY_CHANGES, type SubmittalHistory } from '@innovo/contracts';
import { holderStages, type FieldChange, type LatestFile, type LogType } from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../platform/clock';
import { GetRevisionHistory } from './register-queries';

/** Port of the change records (ADR-0024). Append-only: a sync records, the history reads. */
export interface RecordedChange extends FieldChange {
  readonly submittalId: string;
}

export interface StoredChange {
  readonly id: string;
  readonly submittalId: string;
  readonly field: string;
  readonly oldValue: string | number | null;
  readonly newValue: string | number | null;
  /** ISO. */
  readonly changedAt: string;
  readonly fileName: string;
}

export interface ChangeBatch {
  readonly projectId: string;
  readonly sourceFileId: string;
  readonly syncRunId: string;
  readonly at: Date;
  readonly changes: readonly RecordedChange[];
}

export interface SubmittalChangeStore {
  /** Joins the sync's transaction. */
  record(batch: ChangeBatch): Promise<void>;
  /** Newest first, at most `take`. */
  listOf(submittalIds: readonly string[], take: number): Promise<StoredChange[]>;
  /** Every change of one log recorded at or after `since`, oldest first. */
  listSince(projectId: string, logType: LogType, since: string): Promise<StoredChange[]>;
  /** `listSince` of many projects in one read, by project id; a project without changes is not in it. */
  listSinceOf(projectIds: readonly string[], logType: LogType, since: string): Promise<ReadonlyMap<string, StoredChange[]>>;
  /** The file of the newest change of one log; null when none was ever recorded. */
  newest(projectId: string, logType: LogType): Promise<LatestFile | null>;
}
export const SUBMITTAL_CHANGE_STORE = Symbol('SUBMITTAL_CHANGE_STORE');

/** GET .../submittals/{id}/history: the holder timeline and the recorded changes of every revision of the same Ref. */
@Injectable()
export class GetSubmittalHistory {
  constructor(
    @Inject(GetRevisionHistory) private readonly revisions: GetRevisionHistory,
    @Inject(SUBMITTAL_CHANGE_STORE) private readonly changes: SubmittalChangeStore,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(projectId: string, submittalId: string): Promise<SubmittalHistory> {
    const { items } = await this.revisions.execute(projectId, submittalId);
    const revOf = new Map(items.map((s) => [s.id, s.rev]));
    const stored = await this.changes.listOf([...revOf.keys()], MAX_HISTORY_CHANGES);
    const dates = items.map((s) => ({
      rev: s.rev,
      dateReceivedFromSubcon: s.logType === 'MS' ? s.dateReceivedFromSubcon : null,
      dateSubmitted: s.dateSubmitted,
      dateReturned: s.dateReturned,
      dateSentToSubcon: s.logType === 'MS' ? s.dateSentToSubcon : null,
      consultantCode: s.consultantCode,
    }));
    return {
      stages: holderStages(dates, this.clock.today()),
      changes: stored.map(({ submittalId: id, ...change }) => ({ ...change, rev: revOf.get(id) ?? 0 })),
    };
  }
}
