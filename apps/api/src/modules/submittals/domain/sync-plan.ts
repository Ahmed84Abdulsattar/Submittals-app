import type { SubmittalRowData } from '@innovo/domain';
import type { StoredRow } from './row-model';

/** One record of a file as the importer hands it over: the values, their upsert key and where they sit. */
export interface FileRecord {
  readonly rowKey: string;
  readonly data: SubmittalRowData;
  /** Row warning codes. */
  readonly warnings: readonly string[];
  readonly sheet: string;
  /** D33: header labels of the mandatory values an admin accepted as missing (empty / absent for a complete row). */
  readonly missingFields?: readonly string[] | undefined;
}

export interface RowChange {
  readonly row: StoredRow;
  readonly record: FileRecord;
}

/** What applying a whole file does to the stored rows of its scope (ADR-0007 section 7). */
export interface SyncChanges {
  /** Not stored yet. */
  readonly added: readonly FileRecord[];
  /** Values differ, or the row comes back after being soft-removed. */
  readonly changed: readonly RowChange[];
  /** Same values but the row moved in its file, changed file or has other warnings. */
  readonly touched: readonly RowChange[];
  readonly unchanged: number;
  /** Live stored rows that are no longer in the file. */
  readonly removed: readonly StoredRow[];
}

/** JSON.stringify replacer: object keys in a fixed order (stored rows come back in schema order, imported ones in file order). */
function sortedKeys(_key: string, value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
}

/** The values of a row without where it sits in its file (a moved row is not a change). */
export function rowContent(row: SubmittalRowData): string {
  return JSON.stringify({ ...row, sourceRow: null, sourceFileId: null }, sortedKeys);
}

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

function movedOrRelabelled(row: StoredRow, record: FileRecord, sourceFileId: string): boolean {
  return (
    row.sheet !== record.sheet ||
    row.data.sourceRow !== record.data.sourceRow ||
    row.sourceFile.id !== sourceFileId ||
    !sameList(row.warnings, record.warnings)
  );
}

/**
 * Diffs the complete set of records of a file against the stored rows of its scope (live and soft-removed ones).
 * Stored rows missing from the file are `removed` (only the ones still live); a removed row that is in the file again
 * is `changed`, so its removal is cleared and its corrections are reconciled again.
 */
export function planSyncChanges(
  stored: readonly StoredRow[],
  records: readonly FileRecord[],
  sourceFileId: string,
): SyncChanges {
  const byKey = new Map(stored.map((r) => [r.rowKey, r]));
  const seen = new Set<string>();
  const added: FileRecord[] = [];
  const changed: RowChange[] = [];
  const touched: RowChange[] = [];
  let unchanged = 0;
  for (const record of records) {
    seen.add(record.rowKey);
    const row = byKey.get(record.rowKey);
    if (row === undefined) added.push(record);
    else if (row.removedAt !== null || rowContent(row.data) !== rowContent(record.data))
      changed.push({ row, record });
    else if (movedOrRelabelled(row, record, sourceFileId)) touched.push({ row, record });
    else unchanged += 1;
  }
  const removed = stored.filter((r) => r.removedAt === null && !seen.has(r.rowKey));
  return { added, changed, touched, unchanged, removed };
}
