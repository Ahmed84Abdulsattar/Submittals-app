import { isCorrectableField, type SubmittalRowData } from '../submittal';
import type { CorrectedField, Correction } from './types';
import { coerceFieldValue, fieldValueOf } from './values';

/** A row with corrections applied: the values every rule, KPI, register and snapshot uses (ADR-0012). */
export interface EffectiveRow {
  readonly row: SubmittalRowData;
  /** Empty when nothing is corrected; otherwise the "corrected in app" badge and Excel vs corrected values. */
  readonly corrected: readonly CorrectedField[];
}

/** A correction is in effect while ACTIVE or CONFLICT (a conflict stays in effect until the TM decides). */
export function isInEffect(correction: Pick<Correction, 'status'>): boolean {
  return correction.status === 'ACTIVE' || correction.status === 'CONFLICT';
}

/**
 * Applies the corrections of one row (those with its rowKey that are in effect) on top of its Excel values.
 * Corrections of fields the row's log type cannot correct, or with a value that no longer fits, are ignored.
 * An Overdue Days correction on a legacy row replaces the calculation (`overdueSource` becomes EXCEL = "as given").
 * When several corrections of one field are in effect, the latest (`correctedAt`) wins.
 */
export function applyCorrections(
  row: SubmittalRowData,
  rowKey: string,
  corrections: readonly Correction[],
): EffectiveRow {
  const active = corrections
    .filter((c) => c.rowKey === rowKey && isInEffect(c) && isCorrectableField(row.logType, c.field))
    .sort((a, b) => a.correctedAt.localeCompare(b.correctedAt));
  const patch: Record<string, unknown> = {};
  const byField = new Map<string, CorrectedField>();
  for (const c of active) {
    const value = coerceFieldValue(c.field, c.correctedValue);
    if (value === undefined) continue;
    patch[c.field] = value;
    byField.set(c.field, {
      field: c.field,
      excelValue: fieldValueOf(row, c.field),
      correctedValue: value,
      correctionId: c.id,
      inConflict: c.status === 'CONFLICT',
    });
  }
  if (byField.has('overdueDays')) patch['overdueSource'] = 'EXCEL';
  return { row: { ...row, ...patch } as SubmittalRowData, corrected: [...byField.values()] };
}
