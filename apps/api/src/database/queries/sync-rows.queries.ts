import { Prisma } from '../generated/client';
import type { DbClient } from '../transaction-runner';

/**
 * Set-based writes of a sync on `submittal_rows`: one statement per chunk instead of one per row. A re-import of an
 * 867-row log sent 867 single-row UPDATEs for its unchanged rows (1.3–3.0 s on the laptop), all inside the log's lock.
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

/**
 * The columns a changed row gets from the file, with their SQL types (the input columns of toColumns plus the file and
 * the run). Constant identifiers only: the values travel as one jsonb parameter.
 */
export const CHANGED_ROW_COLUMNS = {
  source_file_id: 'uuid', last_sync_run_id: 'uuid', source: '"RowSource"', sheet: 'text', row_number: 'int',
  submittal_ref: 'text', rev: 'int', dup_seq: 'int', folder_link: 'text', subcontractor: 'text',
  subcon_transmittal_no: 'text', workflow_ref: 'text', planned_submission_date: 'date', date_submitted: 'date',
  date_returned: 'date', consultant_code: 'text', remarks: 'text', overdue_days: 'int', overdue_source: '"OverdueSource"',
  category: 'text', source_discipline: 'text', custom_fields: 'jsonb', drawings: 'jsonb', warnings: 'text[]',
  accepted_with_missing_data: 'boolean', missing_fields: 'text[]', location_1: 'text', location_2: 'text',
  location_3: 'text', title: 'text', drawing_no: 'text', drawing_title: 'text', sheet_count: 'int', clear_copy: 'text',
  bbs: 'text', material_item: 'text', material_description: 'text', manufacturer: 'text',
  date_received_from_subcon: 'date', consultant_response_ref: 'text', sample_required: 'text', sample_ref: 'text',
  sustainability_review: 'text', transmittal_to_subcon: 'text', date_sent_to_subcon: 'date',
} as const;

export type ChangedRowColumn = keyof typeof CHANGED_ROW_COLUMNS;

/** A changed row: its id and every column of CHANGED_ROW_COLUMNS as JSON (days as YYYY-MM-DD, null when empty). */
export type ChangedRow = { readonly id: string } & { readonly [C in ChangedRowColumn]: unknown };

/** Rows per statement, as the insert: a changed row carries every column, so its JSON is larger than a touch. */
const UPDATE_CHUNK = 500;

const COLUMN_NAMES = Object.keys(CHANGED_ROW_COLUMNS) as ChangedRowColumn[];
const SET_LIST = Prisma.raw(COLUMN_NAMES.map((name) => `${name} = u.${name}`).join(', '));
const RECORD_TYPE = Prisma.raw(['id uuid', ...COLUMN_NAMES.map((name) => `${name} ${CHANGED_ROW_COLUMNS[name]}`)].join(', '));

/**
 * Rows whose values changed in the file: every input column rewritten, the row present again (removed_at cleared)
 * and updated_at = the transaction's now(), as the per-row Prisma update did. One statement per chunk; row-level
 * security and the row triggers apply as for any update. [] sends no statement.
 */
export async function updateSubmittalRows(db: DbClient, rows: readonly ChangedRow[]): Promise<void> {
  for (let at = 0; at < rows.length; at += UPDATE_CHUNK) {
    const chunk = rows.slice(at, at + UPDATE_CHUNK);
    await db.$executeRaw(Prisma.sql`
      UPDATE submittal_rows AS r
      SET ${SET_LIST}, removed_at = NULL, removed_by_sync_run_id = NULL, updated_at = now()
      FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS u(${RECORD_TYPE})
      WHERE r.id = u.id`);
  }
}

/** The corrections in effect on a row as its denormalised `overrides` ({ field: value }, ADR-0012). */
export interface RowOverridesWrite {
  readonly id: string;
  readonly overrides: Readonly<Record<string, unknown>>;
}

/** Many rows' `overrides` (and updated_at) in one statement per chunk, as one update per row wrote them. [] sends none. */
export async function setSubmittalRowOverrides(db: DbClient, rows: readonly RowOverridesWrite[]): Promise<void> {
  for (let at = 0; at < rows.length; at += UPDATE_CHUNK) {
    const chunk = rows.slice(at, at + UPDATE_CHUNK);
    await db.$executeRaw(Prisma.sql`
      UPDATE submittal_rows AS r
      SET overrides = u.overrides, updated_at = now()
      FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS u(id uuid, overrides jsonb)
      WHERE r.id = u.id`);
  }
}
