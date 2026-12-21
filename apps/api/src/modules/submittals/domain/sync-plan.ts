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

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/** Same values, but the row moved in its file, comes from another file version or has other warnings. */
export function movedOrRelabelled(row: StoredRow, record: FileRecord, sourceFileId: string): boolean {
  return (
    row.sheet !== record.sheet ||
    row.data.sourceRow !== record.data.sourceRow ||
    row.sourceFile.id !== sourceFileId ||
    !sameList(row.warnings, record.warnings)
  );
}
