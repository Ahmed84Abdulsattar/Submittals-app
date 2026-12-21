import { diffRows } from '@innovo/importer';
import type { StoredRow } from '../domain/row-model';
import { movedOrRelabelled, type FileRecord, type RowChange, type SyncChanges } from '../domain/sync-plan';

/**
 * Diffs the complete set of records of a file against the stored rows of its scope (live and soft-removed ones) with the
 * importer's rule (the same one the preview and the holds use). Stored rows missing from the file are `removed` (only the
 * live ones); a removed row that is in the file again is `changed`, so its removal is cleared and its corrections are
 * reconciled again. Rows with the same values that moved, changed file or warnings are `touched`.
 */
export function planSyncChanges(
  stored: readonly StoredRow[],
  records: readonly FileRecord[],
  sourceFileId: string,
): SyncChanges {
  const diff = diffRows(records, stored);
  const touched: RowChange[] = [];
  let unchanged = 0;
  for (const { record, existing: row } of diff.unchanged) {
    if (movedOrRelabelled(row, record, sourceFileId)) touched.push({ row, record });
    else unchanged += 1;
  }
  const changed = diff.changed.map(({ record, existing: row }) => ({ row, record }));
  return { added: diff.added, changed, touched, unchanged, removed: diff.removed };
}
