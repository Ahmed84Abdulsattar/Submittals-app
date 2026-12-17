import type { SyncCounts, SyncHold } from '@innovo/contracts';
import type { PlannedHold, SyncPlan } from '@innovo/importer';
import { countLatest } from '@innovo/domain';
import type { ParsedFile } from './parse-file';
import type { ApplyRowsResult, OldFormatCounts, SkippedWrite, StoredPlanRow, WarningWrite } from './ports';

/** Builders for what a sync leaves behind: counts, holds, row warnings and skipped rows (contracts shapes). */

export const ZERO_COUNTS: SyncCounts = {
  rows: 0,
  new: 0,
  changed: 0,
  unchanged: 0,
  removed: 0,
  warnings: 0,
  skipped: 0,
  correctionsResolved: 0,
  correctionsInConflict: 0,
  mepExcluded: 0,
  normalisedStatuses: 0,
  skippedByReason: {},
};

const NO_CORRECTIONS = { correctionsResolved: 0, correctionsInConflict: 0 };

export type CorrectionOutcome = Pick<ApplyRowsResult, 'correctionsResolved' | 'correctionsInConflict'>;

/** Counts of a run: what the plan did to the rows, plus the warnings and the corrections the apply reconciled. */
export function countsOf(
  parsed: ParsedFile,
  plan: SyncPlan<StoredPlanRow>,
  extraWarnings: number,
  oldFormat: OldFormatCounts,
  corrections: CorrectionOutcome = NO_CORRECTIONS,
): SyncCounts {
  const skippedByReason: SyncCounts['skippedByReason'] = {};
  for (const s of parsed.skipped) skippedByReason[s.reason] = (skippedByReason[s.reason] ?? 0) + 1;
  return {
    rows: parsed.records.length + parsed.skipped.length,
    new: plan.added.length,
    changed: plan.changed.length,
    unchanged: plan.unchanged.length,
    removed: plan.removed.length,
    warnings: parsed.warnings.length + extraWarnings,
    skipped: parsed.skipped.length,
    correctionsResolved: corrections.correctionsResolved,
    correctionsInConflict: corrections.correctionsInConflict,
    mepExcluded: parsed.mepExcluded,
    normalisedStatuses: parsed.normalisedStatuses,
    skippedByReason,
    submittals: countLatest(parsed.records.map((r) => r.data)),
    ...(oldFormat.rows === 0 ? {} : { oldFormatSubmittals: oldFormat.submittals }),
  };
}

export const holdsOf = (plan: SyncPlan<StoredPlanRow>): SyncHold[] =>
  plan.holds.map((h: PlannedHold) => ({ code: h.code, message: h.message, legacyRowsToRetire: h.legacyRowsToRetire }));

/** The row warnings the importer found, plus one CORRECTION_CONFLICT per new conflict (informational). */
export function warningWrites(parsed: ParsedFile, result: ApplyRowsResult | null): WarningWrite[] {
  const found: WarningWrite[] = parsed.warnings.map((w) => ({
    rowNumber: Math.max(1, w.row ?? 1),
    code: w.code,
    field: w.field,
    message: w.message,
    details: null,
  }));
  const conflicts: WarningWrite[] = (result?.conflicts ?? []).map((c) => ({
    rowNumber: Math.max(1, c.row ?? 1),
    code: 'CORRECTION_CONFLICT',
    field: c.field,
    message: `Excel changed ${c.field} of a row that has a Technical Manager correction.`,
    details: { recordKey: c.rowKey ?? null, field: c.field, excelOld: c.excelOld, excelNew: c.excelNew, correctionValue: c.correctionValue },
  }));
  return [...found, ...conflicts];
}

export const skippedWrites = (parsed: ParsedFile): SkippedWrite[] =>
  parsed.skipped.map((s) => ({ sheet: parsed.sheet, rowNumber: Math.max(1, s.row), ref: s.ref, reason: s.reason, fields: [...s.fields] }));
