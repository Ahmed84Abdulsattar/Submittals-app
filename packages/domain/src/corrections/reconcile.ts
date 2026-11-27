import { CorrectionStateError } from '../errors';
import type { SubmittalRowData } from '../submittal';
import { isInEffect } from './apply';
import type {
  Correction,
  CorrectionResolution,
  CorrectionStatus,
  CorrectionTransition,
  FieldValue,
} from './types';
import { fieldValueOf, sameFieldValue } from './values';

/** A correction after a rule, plus the audit transition when its status or conflict value changed. */
export interface CorrectionUpdate {
  readonly correction: Correction;
  readonly transition: CorrectionTransition | null;
}

export interface Reconciliation {
  /** Same order as the input; unchanged corrections are returned as they were. */
  readonly corrections: readonly Correction[];
  readonly transitions: readonly CorrectionTransition[];
}

function move(
  c: Correction,
  to: CorrectionStatus,
  excelValue: FieldValue,
  changes: Partial<Pick<Correction, 'excelValue' | 'conflictExcelValue' | 'resolution'>>,
): CorrectionUpdate {
  const resolution: CorrectionResolution | null = changes.resolution ?? null;
  const correction: Correction = { ...c, ...changes, status: to, resolution };
  return {
    correction,
    transition: { correctionId: c.id, from: c.status, to, resolution, excelValue },
  };
}

const unchanged = (correction: Correction): CorrectionUpdate => ({ correction, transition: null });

/** Outcome for one correction in effect, given the new Excel row (ADR-0012 + C1). */
function reconcileOne(c: Correction, excelRow: SubmittalRowData): CorrectionUpdate {
  const excel = fieldValueOf(excelRow, c.field);
  if (c.field === 'overdueDays') {
    // C1: Excel recalculates Overdue Days daily, so it never conflicts; it resolves once the row is returned.
    if (excelRow.dateReturned === null) return unchanged(c);
    return move(c, 'RESOLVED', excel, { resolution: 'AUTO_MATCHED', conflictExcelValue: null });
  }
  if (sameFieldValue(excel, c.correctedValue)) {
    return move(c, 'RESOLVED', excel, { resolution: 'AUTO_MATCHED', conflictExcelValue: null });
  }
  if (sameFieldValue(excel, c.excelValue)) {
    return c.status === 'CONFLICT'
      ? move(c, 'ACTIVE', excel, { conflictExcelValue: null })
      : unchanged(c);
  }
  if (c.status === 'CONFLICT' && sameFieldValue(excel, c.conflictExcelValue)) return unchanged(c);
  return move(c, 'CONFLICT', excel, { conflictExcelValue: excel });
}

/**
 * Reconciles the corrections of one row with the row as read from the newly applied file (ADR-0012), in the sync
 * transaction. `excelRow` null = the row left the file (soft-removed): its corrections are kept unchanged and apply
 * again if it returns. Excel = corrected value -> RESOLVED (AUTO_MATCHED); Excel unchanged -> stays; Excel changed to
 * another value -> CONFLICT (still in effect). Overdue Days never conflicts (C1). Corrections not in effect are left alone.
 */
export function reconcileCorrections(
  corrections: readonly Correction[],
  excelRow: SubmittalRowData | null,
): Reconciliation {
  const updates = corrections.map((c) =>
    excelRow === null || !isInEffect(c) ? unchanged(c) : reconcileOne(c, excelRow),
  );
  return {
    corrections: updates.map((u) => u.correction),
    transitions: updates.flatMap((u) => (u.transition === null ? [] : [u.transition])),
  };
}

/** TM decision on a conflict: keep the correction; the new Excel value becomes its baseline. */
export function keepCorrection(c: Correction): CorrectionUpdate {
  if (c.status !== 'CONFLICT') throw new CorrectionStateError(c.id, c.status);
  return move(c, 'ACTIVE', c.conflictExcelValue, {
    excelValue: c.conflictExcelValue,
    conflictExcelValue: null,
  });
}

/** TM decision on a conflict: accept the Excel value; the correction stops applying. */
export function acceptExcel(c: Correction): CorrectionUpdate {
  if (c.status !== 'CONFLICT') throw new CorrectionStateError(c.id, c.status);
  return move(c, 'RESOLVED', c.conflictExcelValue, {
    resolution: 'ACCEPT_EXCEL',
    conflictExcelValue: null,
  });
}

/** TM withdraws a correction in effect. */
export function withdrawCorrection(c: Correction): CorrectionUpdate {
  if (!isInEffect(c)) throw new CorrectionStateError(c.id, c.status);
  return move(c, 'WITHDRAWN', c.conflictExcelValue ?? c.excelValue, { conflictExcelValue: null });
}
