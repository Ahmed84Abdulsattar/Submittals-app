import { refKeyOf, type LogType } from '@innovo/domain';
import type { StoredRow } from './row-model';

/** What a revision count needs of a stored row (D39). */
export interface RevisionKey {
  readonly logType: LogType;
  readonly submittalRef: string;
  /** Soft-removed from the file: not part of the revision history, so not counted. */
  readonly removed: boolean;
}

/** How many revisions the Ref. of a row has. */
export type RevisionCounter = (row: { readonly logType: LogType; readonly submittalRef: string }) => number;

const keyOf = (logType: LogType, submittalRef: string): string => `${logType}|${refKeyOf(submittalRef)}`;

/**
 * Counts revisions per Ref. (same log type, Ref. compared as the domain does): every row the revision history shows
 * (L, S, X and retired legacy), soft-removed rows left out. Never below 1: a row always counts as one revision of its Ref.
 */
export function revisionCounter(keys: readonly RevisionKey[]): RevisionCounter {
  const counts = new Map<string, number>();
  for (const k of keys) {
    if (k.removed) continue;
    const key = keyOf(k.logType, k.submittalRef);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (row) => Math.max(1, counts.get(keyOf(row.logType, row.submittalRef)) ?? 0);
}

/** The revision key of a stored row (for counts over rows already loaded, e.g. one Ref.). */
export const revisionKeyOf = (row: StoredRow): RevisionKey => ({
  logType: row.data.logType,
  submittalRef: row.data.submittalRef,
  removed: row.removedAt !== null,
});
