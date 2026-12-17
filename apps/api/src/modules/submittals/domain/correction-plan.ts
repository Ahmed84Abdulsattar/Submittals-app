import {
  applyCorrections,
  assertDatesInOrder,
  coerceFieldValue,
  fieldValueOf,
  isInEffect,
  validateCorrection,
  withdrawCorrection,
  type Correction,
  type FieldValue,
} from '@innovo/domain';
import { CorrectionFieldInConflictError, RowNotCorrectableError } from './errors';
import type { StoredRow } from './row-model';

export interface CorrectionRequest {
  readonly id: string;
  readonly row: StoredRow;
  /** Corrections in effect (ACTIVE or CONFLICT) for the row. */
  readonly inEffect: readonly Correction[];
  readonly field: string;
  readonly value: FieldValue;
  readonly reason: string;
  readonly userId: string;
  /** ISO timestamp of the request (audit time). */
  readonly nowIso: string;
}

export interface CorrectionPlan {
  readonly created: Correction;
  /** Earlier open corrections of the same field that the new one takes over (now WITHDRAWN). */
  readonly replaced: readonly Correction[];
}

/**
 * A new Technical Manager correction (ADR-0012): validated (field correctable for the log type, reason given, value of
 * the right type, the two review dates in order), refused on a retired or removed row and while the field has a conflict
 * to decide, and replacing an earlier open correction of the same field. The Excel value it is made against is the stored (Excel) value.
 */
export function planCorrection(request: CorrectionRequest): CorrectionPlan {
  const { row } = request;
  const checked = validateCorrection(row.data.logType, request.field, request.value, request.reason);
  if (row.retiredAt !== null) throw new RowNotCorrectableError('RETIRED');
  if (row.removedAt !== null) throw new RowNotCorrectableError('REMOVED');
  const same = request.inEffect.filter((c) => c.field === checked.field);
  if (same.some((c) => c.status === 'CONFLICT')) throw new CorrectionFieldInConflictError(checked.field);
  assertDatesInOrder(applyCorrections(row.data, row.rowKey, request.inEffect).row, checked.field, checked.value);
  const created: Correction = {
    id: request.id,
    rowKey: row.rowKey,
    field: checked.field,
    excelValue: fieldValueOf(row.data, checked.field),
    correctedValue: checked.value,
    reason: request.reason.trim(),
    correctedBy: request.userId,
    correctedAt: request.nowIso,
    status: 'ACTIVE',
    conflictExcelValue: null,
    resolution: null,
  };
  return { created, replaced: same.map((c) => withdrawCorrection(c).correction) };
}

/**
 * The `{ field: correctedValue }` map of the corrections in effect, the denormalised copy kept on the row so the
 * reporting views apply it (ADR-0012). Latest correction of a field wins; values that no longer fit are left out,
 * as `applyCorrections` ignores them.
 */
export function overridesOf(corrections: readonly Correction[]): Record<string, FieldValue> {
  const overrides: Record<string, FieldValue> = {};
  const ordered = corrections
    .filter(isInEffect)
    .sort((a, b) => a.correctedAt.localeCompare(b.correctedAt));
  for (const c of ordered) {
    const value = coerceFieldValue(c.field, c.correctedValue);
    if (value !== undefined) overrides[c.field] = value;
  }
  return overrides;
}
