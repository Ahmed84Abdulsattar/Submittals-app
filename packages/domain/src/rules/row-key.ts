import type { SubmittalRowData } from '../submittal';
import { refKeyOf } from './revision';

type KeyFields = Pick<
  SubmittalRowData,
  'logType' | 'submittalRef' | 'rev' | 'source' | 'sourceFileId' | 'dateSubmitted'
>;

/** Occurrence of a duplicated Ref.+Rev. in one file: 1-based among rows with the same key and Date Submitted. */
export interface DuplicateOccurrence {
  readonly occurrence: number;
}

/**
 * Upsert identity of a row within its project (ADR-0007 §7; legacy ADR-0011 A2): log type + Submittal Ref. No.
 * (upper-case) + Rev.; legacy rows add their source file. Only when the same Ref.+Rev. appears more than once in one file
 * are Date Submitted and the occurrence added, so editing a date of a singleton never creates a new record.
 */
export function rowKeyOf(row: KeyFields, duplicate?: DuplicateOccurrence): string {
  const source = row.source === 'LEGACY' ? `LEGACY:${row.sourceFileId ?? ''}` : 'UNIFIED';
  const base = [row.logType, source, refKeyOf(row.submittalRef), String(row.rev)];
  if (duplicate === undefined) return base.join('|');
  return [...base, row.dateSubmitted ?? '', String(duplicate.occurrence)].join('|');
}

export interface RowKeyAssignment {
  /** One key per row, same order. */
  readonly keys: readonly string[];
  /** Indexes of rows that share their Ref.+Rev. with another row of the file (row warning DUPLICATE_REF_REV). */
  readonly duplicates: readonly number[];
}

/** Keys for the rows of one file, in row order, with duplicates disambiguated (ADR-0007 §7). */
export function assignRowKeys(rows: readonly KeyFields[]): RowKeyAssignment {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const base = rowKeyOf(row);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const duplicates: number[] = [];
  const keys = rows.map((row, index) => {
    const base = rowKeyOf(row);
    if ((counts.get(base) ?? 0) < 2) return base;
    duplicates.push(index);
    const dateKey = `${base}|${row.dateSubmitted ?? ''}`;
    const occurrence = (seen.get(dateKey) ?? 0) + 1;
    seen.set(dateKey, occurrence);
    return rowKeyOf(row, { occurrence });
  });
  return { keys, duplicates };
}
