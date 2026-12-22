/** Technical Manager corrections (ADR-0012): field-level overrides, reconciled on every sync. */
export type {
  CorrectedField,
  Correction,
  CorrectionResolution,
  CorrectionStatus,
  CorrectionTransition,
  FieldValue,
} from './types';
export { applyCorrections, isInEffect } from './apply';
export type { EffectiveRow } from './apply';
export { assertDatesInOrder } from './date-order';
export { acceptExcel, keepCorrection, reconcileCorrections, withdrawCorrection } from './reconcile';
export type { CorrectionUpdate, Reconciliation } from './reconcile';
export { coerceFieldValue, fieldValueOf, sameFieldValue, validateCorrection } from './values';
