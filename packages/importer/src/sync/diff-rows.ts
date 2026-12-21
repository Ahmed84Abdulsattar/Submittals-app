import type { SubmittalRowData } from '@innovo/domain';

/**
 * The one sync diff rule (ADR-0007 section 7), shared by the preview and holds (`planSync`) and by the write
 * in `submittals`, so the counts a user confirms are the counts that get applied.
 */

/** A row of a file: its upsert key and its values. */
export interface DiffRecord {
  readonly rowKey: string;
  readonly data: SubmittalRowData;
}

/** A row already stored for the project + log type (the caller's own row type may carry more). */
export interface PreviousRow {
  readonly rowKey: string;
  readonly data: SubmittalRowData;
  /** Set when the row was soft-removed by an earlier sync. */
  readonly removedAt: string | null;
}

/** A record of the file paired with the stored row it updates. */
export interface RowPair<S extends PreviousRow, R extends DiffRecord> {
  readonly record: R;
  readonly existing: S;
}

export interface RowDiff<S extends PreviousRow, R extends DiffRecord> {
  /** Not stored yet. */
  readonly added: R[];
  /** Rows whose values differ, or that come back after being soft-removed. */
  readonly changed: RowPair<S, R>[];
  /** Same values (a row that only moved in its file is unchanged). */
  readonly unchanged: RowPair<S, R>[];
  /** Live stored rows that are no longer in the file (soft-removed on apply). */
  readonly removed: S[];
}

/** JSON.stringify replacer: object keys in a fixed order (stored rows come back in schema order, imported ones in file order). */
function sortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

/** Compare key: the values of a row, without where it sits in the file (a moved row is not a change). */
export function rowContentKey(row: SubmittalRowData): string {
  return JSON.stringify({ ...row, sourceRow: null, sourceFileId: null }, sortedKeys);
}

/**
 * Diffs the complete set of records of a file against the stored rows of its scope (live and soft-removed ones).
 * Stored rows missing from the file are `removed` (only the live ones); a soft-removed row in the file again is `changed`.
 */
export function diffRows<S extends PreviousRow, R extends DiffRecord>(records: readonly R[], previous: readonly S[]): RowDiff<S, R> {
  const byKey = new Map(previous.map((r) => [r.rowKey, r]));
  const seen = new Set<string>();
  const added: R[] = [];
  const changed: RowPair<S, R>[] = [];
  const unchanged: RowPair<S, R>[] = [];
  for (const record of records) {
    seen.add(record.rowKey);
    const stored = byKey.get(record.rowKey);
    if (stored === undefined) added.push(record);
    else if (stored.removedAt !== null || rowContentKey(stored.data) !== rowContentKey(record.data)) changed.push({ record, existing: stored });
    else unchanged.push({ record, existing: stored });
  }
  const removed = previous.filter((r) => r.removedAt === null && !seen.has(r.rowKey));
  return { added, changed, unchanged, removed };
}
