import { Prisma } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * Set-based writes of a sync on `submittal_rows` (risk R-PERF5): one statement per chunk instead of one per row. A
 * re-import of an 867-row log sent 867 single-row UPDATEs for its unchanged rows (1.3–3.0 s on the laptop).
 */

/** An unchanged row seen again in the file: it now belongs to this file and run, at this sheet / row, with these warnings. */
export interface TouchedRow {
  readonly id: string;
  readonly sourceFileId: string;
  readonly syncRunId: string;
  readonly sheet: string;
  /** Excel row number, >= 1 (CHECK submittal_rows_row_number_positive). */
  readonly rowNumber: number;
  readonly warnings: readonly string[];
}

/** Rows per statement: one JSON parameter each, so no bind-parameter limit applies; bounded to keep a statement small. */
const TOUCH_CHUNK = 5_000;

/**
 * The same columns the per-row Prisma update wrote: source_file_id, last_sync_run_id, sheet, row_number, warnings and
 * updated_at (Prisma's @updatedAt; here the transaction's now()). The rows travel as ONE jsonb parameter, so nothing
 * is concatenated into the SQL. Row-level security applies as for any update. [] sends no statement.
 */
export async function touchSubmittalRows(db: DbClient, rows: readonly TouchedRow[]): Promise<void> {
  for (let at = 0; at < rows.length; at += TOUCH_CHUNK) {
    const chunk = rows.slice(at, at + TOUCH_CHUNK).map((r) => ({
      id: r.id,
      source_file_id: r.sourceFileId,
      last_sync_run_id: r.syncRunId,
      sheet: r.sheet,
      row_number: r.rowNumber,
      warnings: [...r.warnings],
    }));
    await db.$executeRaw(Prisma.sql`
      UPDATE submittal_rows AS r
      SET source_file_id = u.source_file_id, last_sync_run_id = u.last_sync_run_id, sheet = u.sheet,
          row_number = u.row_number, warnings = u.warnings, updated_at = now()
      FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb)
        AS u(id uuid, source_file_id uuid, last_sync_run_id uuid, sheet text, row_number int, warnings text[])
      WHERE r.id = u.id`);
  }
}
