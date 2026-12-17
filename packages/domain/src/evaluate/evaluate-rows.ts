import type { RevisionState } from '../codes';
import type { IsoDate } from '../dates';
import { categoryOf, type ProjectSettings } from '../project';
import { classificationOf, type ClassificationResult } from '../rules/classification';
import { revisionGroupOf, revisionStatesOf, statusOf } from '../rules/revision';
import {
  calculatedOverdueDays,
  clearCopyReminder,
  daysUnderReview,
  dueDateOf,
  reviewPeriodOf,
  submissionDelay,
} from '../rules/timing';
import { nextStepOf } from '../rules/look-ahead';
import { subcontractorIdentities } from '../rules/subcontractor-alias';
import type { SubmittalRowData } from '../submittal';
import type { RowWarning, RowWarningCode } from '../warnings';
import type { EvaluatedRow } from './types';

type WarningText = (row: SubmittalRowData, result: ClassificationResult) => string;

const WARNING_TEXT: Partial<Record<RowWarningCode, [field: string, message: WarningText]>> = {
  UNKNOWN_CATEGORY: [
    'category',
    (r) => `Category "${r.category ?? ''}" is not in the project's Lists`,
  ],
  UNKNOWN_MATERIAL_ITEM: [
    'materialItem',
    (r) => `Material Item "${r.materialItem ?? ''}" is not in the project's Lists`,
  ],
  UNKNOWN_DISCIPLINE: [
    'discipline',
    (_r, c) => `Discipline '${c.unresolvedDiscipline ?? ''}' is not in the list; counted as Others`,
  ],
};

function warning(
  code: RowWarningCode,
  row: SubmittalRowData,
  result: ClassificationResult,
): RowWarning {
  const [field, message] = WARNING_TEXT[code] ?? [null, () => code];
  return { code, row: row.sourceRow, field, message: message(row, result) };
}

/** Overdue Days used by the KPIs: the Excel value (unified, or a TM correction) or calculated for the report date (legacy). */
export function effectiveOverdueDays(
  row: SubmittalRowData,
  settings: ProjectSettings,
  today: IsoDate,
): number {
  return row.overdueSource === 'CALCULATED'
    ? calculatedOverdueDays(row, settings, today)
    : row.overdueDays;
}

/** Every calculated column of one row, given its revision state (docs/05 §4). */
export function evaluateRow(
  row: SubmittalRowData,
  revisionState: RevisionState,
  settings: ProjectSettings,
  today: IsoDate,
  identify = subcontractorIdentities(settings.subcontractorAliases),
): EvaluatedRow {
  const status = statusOf(row);
  const kpiCategory = status === null ? null : categoryOf(status, settings);
  const classified = classificationOf(row, settings);
  const { classification } = classified;
  const overdueDays = effectiveOverdueDays(row, settings, today);
  const delay = submissionDelay(row, today);
  const dueDate = dueDateOf(row, settings);
  return {
    row,
    revisionState,
    status,
    kpiCategory,
    classification,
    subcontractor: identify(row.subcontractor),
    reviewPeriod: reviewPeriodOf(row, settings),
    dueDate,
    daysUnderReview: daysUnderReview(row, today),
    submissionDelay: delay,
    overdueDays,
    withConsultant: row.dateSubmitted !== null && row.dateReturned === null,
    overdue: overdueDays > 0,
    lateVsPlan: kpiCategory === 'NOT_SUBMITTED' && delay !== null && delay > 0,
    nextStep: nextStepOf(status, { plannedSubmissionDate: row.plannedSubmissionDate, dueDate, overdue: overdueDays > 0 }, today),
    clearCopyReminder: clearCopyReminder(row, status, revisionState === 'L'),
    rejections: kpiCategory === 'REJECTED' ? 1 : 0,
    warnings: classified.warnings.map((code) => warning(code, row, classified)),
  };
}

/**
 * Evaluates the rows of ONE project (effective values: corrections already applied) for a report date. L/S/X is computed
 * across all given rows, so pass the whole project (both log types, every source file), then filter. Same order as `rows`.
 */
export function evaluateRows(
  rows: readonly SubmittalRowData[],
  settings: ProjectSettings,
  today: IsoDate,
): EvaluatedRow[] {
  const states = revisionStatesOf(rows);
  const identify = subcontractorIdentities(settings.subcontractorAliases);
  return withRejections(rows.map((row, i) => evaluateRow(row, states[i] ?? 'L', settings, today, identify)));
}

/** Every revision knows how often its submittal was rejected, over all the revisions in the log. */
function withRejections(rows: readonly EvaluatedRow[]): EvaluatedRow[] {
  const counts = new Map<string, number>();
  for (const e of rows) {
    if (e.kpiCategory === 'REJECTED') counts.set(revisionGroupOf(e.row), (counts.get(revisionGroupOf(e.row)) ?? 0) + 1);
  }
  return counts.size === 0 ? [...rows] : rows.map((e) => ({ ...e, rejections: counts.get(revisionGroupOf(e.row)) ?? 0 }));
}
