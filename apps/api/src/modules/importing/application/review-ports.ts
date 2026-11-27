import type { LogType, SubmittalRowData } from '@innovo/domain';
import type { ReviewDecision } from '@innovo/importer';

/** Ports for the rows held for review (D33). */

/** A review row as a run leaves it behind. */
export interface ReviewRowWrite {
  readonly sheet: string;
  readonly rowNumber: number;
  readonly ref: string;
  readonly rev: number | null;
  /** Header labels of the missing / failing mandatory values. */
  readonly missing: readonly string[];
  /** The row as it would be imported (an accepted row is inserted from it). */
  readonly data: SubmittalRowData;
  readonly hash: string;
  readonly decision: ReviewDecision;
  readonly decidedBy: string | null;
  readonly decidedAt: Date | null;
}

/** A decision an earlier file already got for the same Ref + Rev + values. */
export interface StoredDecision {
  readonly decision: ReviewDecision;
  readonly decidedBy: string | null;
  readonly decidedAt: Date | null;
}

export interface ReviewRowView {
  readonly id: string;
  readonly fileId: string;
  readonly projectId: string | null;
  readonly logType: LogType;
  readonly sheet: string;
  readonly rowNumber: number;
  readonly ref: string;
  readonly rev: number | null;
  readonly missing: readonly string[];
  readonly decision: ReviewDecision;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly decidedByName: string | null;
}

/** Filter of the review list; `decision` is left out of the counts. */
export interface ReviewFilter {
  readonly projectId?: string | undefined;
  readonly fileId?: string | undefined;
  readonly logType?: LogType | undefined;
}

export interface ReviewCounts {
  readonly pending: number;
  readonly accepted: number;
  readonly rejected: number;
}

export interface ReviewRows {
  /** Decisions already taken in this project + log, by `reviewKeyOf` (Ref + Rev + values fingerprint). */
  decisionsFor(projectId: string, logType: LogType): Promise<Map<string, StoredDecision>>;
  listForFile(fileId: string, decision?: readonly ReviewDecision[]): Promise<ReviewRowView[]>;
  /** The rows of a file by id (every row of the file when `ids` is null). */
  find(fileId: string, ids: readonly string[] | null): Promise<ReviewRowView[]>;
  /** Records the decision on those rows; returns how many changed. */
  decide(input: { readonly fileId: string; readonly ids: readonly string[]; readonly decision: ReviewDecision; readonly by: string | null; readonly at: Date }): Promise<number>;
  /** One page of rows (by file, sheet and row), with the total for the same filter. */
  search(filter: ReviewFilter, decision: readonly ReviewDecision[] | undefined, window: { readonly skip: number; readonly take: number }): Promise<{ readonly items: ReviewRowView[]; readonly total: number }>;
  /** Pending / accepted / rejected over a filter (the decision is not part of it). */
  countsFor(filter: ReviewFilter): Promise<ReviewCounts>;
  /** Rows by id, grouped by the file they belong to. */
  groupByFile(ids: readonly string[]): Promise<Map<string, string[]>>;
  /** Counts per file (files without review rows are absent). */
  countsByFile(fileIds: readonly string[] | null): Promise<Map<string, ReviewCounts>>;
}
export const REVIEW_ROWS = Symbol('REVIEW_ROWS');
