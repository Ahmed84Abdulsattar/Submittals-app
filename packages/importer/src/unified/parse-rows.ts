import { cellText } from '../cells';
import { isCellError, type Cell, type Grid } from '../sheet-reader';
import type { CustomColumn } from './match-headers';
import type { FieldSpec, MappingProfile, UnifiedField } from './profile';
import { readField } from './read-field';
import type { FieldValue, ParsedRow, RowWarning, SkippedRow } from './types';

export interface RowEnv {
  readonly profile: MappingProfile;
  /** Column index per matched field. */
  readonly columns: ReadonlyMap<UnifiedField, number>;
  readonly custom: readonly CustomColumn[];
  readonly date1904: boolean;
}

const MAX_CUSTOM_VALUE = 500;

const specOf = (profile: MappingProfile, field: UnifiedField): FieldSpec | undefined => profile.fields.find((f) => f.field === field);

function rawCell(env: RowEnv, row: readonly Cell[], field: UnifiedField): Cell {
  const column = env.columns.get(field);
  return column === undefined ? null : (row[column] ?? null);
}

/** Mandatory-per-row check on the raw cells: a skip reason, or null when the row is complete. */
export function checkMandatory(env: RowEnv, row: readonly Cell[], excelRow: number, ref: string): SkippedRow | null {
  const missing: string[] = [];
  const errors: string[] = [];
  for (const rule of env.profile.mandatory) {
    const cells = rule.anyOf.map((f) => rawCell(env, row, f));
    if (cells.some((c) => !isCellError(c) && cellText(c) !== null)) continue;
    (cells.some(isCellError) ? errors : missing).push(rule.label);
  }
  if (missing.length > 0) return { row: excelRow, reason: 'MISSING_MANDATORY', fields: missing, ref };
  if (errors.length > 0) return { row: excelRow, reason: 'FORMULA_ERROR_IN_MANDATORY', fields: errors, ref };
  return null;
}

function customValues(env: RowEnv, row: readonly Cell[], excelRow: number, warnings: RowWarning[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const column of env.custom.slice(0, env.profile.maxCustomColumns)) {
    const text = cellText(row[column.column] ?? null);
    if (text === null || isCellError(row[column.column] ?? null)) continue;
    if (text.length > MAX_CUSTOM_VALUE) {
      warnings.push({ row: excelRow, code: 'VALUE_TRUNCATED', field: column.header, message: `${column.header}: value cut to ${MAX_CUSTOM_VALUE} characters` });
    }
    values[column.header.slice(0, 80)] = text.slice(0, MAX_CUSTOM_VALUE);
  }
  return values;
}

/** Fields read as input, plus Overdue Days (read as-is). Calculated columns and SN are never read. */
function readable(profile: MappingProfile): FieldSpec[] {
  return profile.fields.filter((f) => (f.kind === 'input' || f.field === 'overdueDays') && f.type !== 'code');
}

/** Typed values of one row, with the warnings of unusable cells. The consultant code stays raw text here (see `readCode`). */
export function parseRow(env: RowEnv, row: readonly Cell[], excelRow: number): ParsedRow {
  const warnings: RowWarning[] = [];
  const values: Partial<Record<UnifiedField, FieldValue>> = {};
  for (const spec of readable(env.profile)) {
    if (!env.columns.has(spec.field)) continue;
    const read = readField(spec, rawCell(env, row, spec.field), env.date1904);
    values[spec.field] = read.value;
    if (read.warning) warnings.push({ row: excelRow, code: read.warning.code, field: spec.field, message: read.warning.message });
  }
  const code = specOf(env.profile, 'consultantCode');
  if (code && env.columns.has('consultantCode')) values.consultantCode = cellText(rawCell(env, row, 'consultantCode'));
  return {
    row: excelRow,
    logType: env.profile.logType,
    values,
    custom: customValues(env, row, excelRow, warnings),
    warnings,
    statusNormalised: false,
    overdueEmpty: !env.columns.has('overdueDays') || typeof values.overdueDays !== 'number' || cellText(rawCell(env, row, 'overdueDays')) === null,
  };
}

/** Rows of the data area that carry a Submittal Ref. No.; blank rows are skipped and scanning never stops early. */
export function candidateRows(grid: Grid, env: RowEnv): { excelRow: number; cells: readonly Cell[]; ref: string | null; refError: boolean }[] {
  const refColumn = env.columns.get('submittalRef');
  const out: { excelRow: number; cells: readonly Cell[]; ref: string | null; refError: boolean }[] = [];
  if (refColumn === undefined) return out;
  for (let r = env.profile.firstDataRow - 1; r < grid.rows.length; r++) {
    const cells = grid.rows[r] ?? [];
    const cell = cells[refColumn] ?? null;
    if (isCellError(cell)) {
      out.push({ excelRow: r + 1, cells, ref: null, refError: true });
      continue;
    }
    const text = cellText(cell);
    if (text !== null) out.push({ excelRow: r + 1, cells, ref: text.normalize('NFKC').replace(/\s+/g, ' ').trim(), refError: false });
  }
  return out;
}
