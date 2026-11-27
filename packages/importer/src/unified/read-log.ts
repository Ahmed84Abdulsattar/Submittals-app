import type { StatusAliasTable, SubmittalRowData, RowWarning } from '@innovo/domain';
import type { Grid } from '../sheet-reader';
import { toRowData } from './assemble';
import { readConsultantCode } from './consultant-code';
import { withRowKeys } from './duplicates';
import { candidateRows, checkMandatory, parseRow, type RowEnv } from './parse-rows';
import { rowChecks, type CheckEnv } from './row-checks';
import { payloadHashOf, type ReviewRow } from './review';
import type { SkippedRow } from './types';

export interface ImportedRecord {
  readonly data: SubmittalRowData;
  /** Upsert key within the project (`rowKeyOf`, duplicates disambiguated). */
  readonly rowKey: string;
  /** Warnings of this row (also listed in the result's flat `warnings`). */
  readonly warnings: readonly RowWarning[];
}

export interface LogRows {
  readonly records: readonly ImportedRecord[];
  /** Rows without a Submittal Ref. No. (always skipped, not reviewable). */
  readonly skipped: readonly SkippedRow[];
  /** D33: rows with a Ref but without another mandatory value, held for review. */
  readonly review: readonly ReviewRow[];
  /** Consultant codes that needed normalising: info for the report, not warnings. */
  readonly normalised: number;
}

type Candidate = ReturnType<typeof candidateRows>[number];

function readOne(env: RowEnv, check: CheckEnv, candidate: Candidate, aliases?: StatusAliasTable) {
  const parsed = parseRow(env, candidate.cells, candidate.excelRow);
  const raw = typeof parsed.values.consultantCode === 'string' ? parsed.values.consultantCode : null;
  const reading = readConsultantCode(raw, aliases);
  const data = toRowData(parsed, reading.code);
  const warnings: RowWarning[] = [...parsed.warnings, ...rowChecks(parsed, data, check)];
  if (reading.warning !== null) {
    warnings.push({ row: parsed.row, code: reading.warning, field: 'consultantCode', message: `"${raw ?? ''}" is not a status code; ignored` });
  }
  return { data, warnings, normalised: reading.normalised };
}

function reviewRowOf(skip: SkippedRow, ref: string, one: ReturnType<typeof readOne>): ReviewRow {
  const data = { ...one.data, submittalRef: ref };
  const rev = data.rev;
  const revMissing = skip.fields.includes('Rev.');
  return {
    row: skip.row, ref, rev: revMissing ? null : rev, reason: skip.reason === 'FORMULA_ERROR_IN_MANDATORY' ? 'FORMULA_ERROR_IN_MANDATORY' : 'MISSING_MANDATORY',
    missing: skip.fields, data, warnings: one.warnings, hash: payloadHashOf(data),
  };
}

/** Parses every candidate row of the data area: skipped rows are listed, the rest become records with their warnings. */
export function readLogRows(grid: Grid, env: RowEnv, check: CheckEnv, aliases?: StatusAliasTable): LogRows {
  const records: { data: SubmittalRowData; warnings: readonly RowWarning[] }[] = [];
  const skipped: SkippedRow[] = [];
  const review: ReviewRow[] = [];
  let normalised = 0;
  for (const candidate of candidateRows(grid, env)) {
    if (candidate.refError || candidate.ref === null) {
      skipped.push({ row: candidate.excelRow, reason: 'FORMULA_ERROR_IN_MANDATORY', fields: ['Submittal Ref. No.'], ref: null });
      continue;
    }
    const skip = checkMandatory(env, candidate.cells, candidate.excelRow, candidate.ref);
    const one = readOne(env, check, candidate, aliases);
    if (skip) {
      review.push(reviewRowOf(skip, candidate.ref, one));
      continue;
    }
    if (one.normalised) normalised++;
    records.push({ data: one.data, warnings: one.warnings });
  }
  return { records: withRowKeys(records), skipped, review, normalised };
}
