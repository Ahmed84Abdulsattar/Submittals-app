import { CONSULTANT_CODES } from '../codes';
import { isIsoDate } from '../dates';
import {
  CorrectionReasonRequiredError,
  FieldNotCorrectableError,
  InvalidCorrectionValueError,
} from '../errors';
import { isCorrectableField, type CorrectableField, type SubmittalRowData } from '../submittal';
import type { FieldValue } from './types';

type FieldKind = 'text' | 'date' | 'count' | 'overdue' | 'code';

const KINDS: Partial<Record<CorrectableField, FieldKind>> = {
  plannedSubmissionDate: 'date',
  dateSubmitted: 'date',
  dateReturned: 'date',
  dateReceivedFromSubcon: 'date',
  dateSentToSubcon: 'date',
  sheetCount: 'count',
  overdueDays: 'overdue',
  consultantCode: 'code',
};

function kindOf(field: CorrectableField): FieldKind {
  return KINDS[field] ?? 'text';
}

/** The row's current value of a correctable field. */
export function fieldValueOf(row: SubmittalRowData, field: CorrectableField): FieldValue {
  return row[field];
}

function asText(value: FieldValue): string | null {
  if (value === null) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function asCount(value: FieldValue): number | null | undefined {
  const text = asText(value);
  if (text === null) return null;
  const n = Number(text);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

/**
 * Coerces a corrected value to the field's type; `undefined` when it is not valid for the field
 * (not an ISO date, not a whole number >= 0, not a consultant code A–E / TR).
 */
export function coerceFieldValue(
  field: CorrectableField,
  value: FieldValue,
): FieldValue | undefined {
  const kind = kindOf(field);
  const text = asText(value);
  if (kind === 'text') return text;
  if (kind === 'date') return text === null || isIsoDate(text) ? text : undefined;
  if (kind === 'code') {
    const code = text?.toUpperCase() ?? null;
    return code === null || (CONSULTANT_CODES as readonly string[]).includes(code)
      ? code
      : undefined;
  }
  const count = asCount(value);
  return kind === 'overdue' ? (count === null ? 0 : count) : count;
}

/** Equality used by reconciliation: blank = blank, text trimmed and case-insensitive, numbers by value. */
export function sameFieldValue(a: FieldValue, b: FieldValue): boolean {
  const [x, y] = [asText(a), asText(b)];
  if (x === null || y === null) return x === y;
  if (x.toLowerCase() === y.toLowerCase()) return true;
  return x !== '' && y !== '' && !Number.isNaN(Number(x)) && Number(x) === Number(y);
}

/** Validates a correction request (field correctable for the log type, reason given, value of the right type). */
export function validateCorrection(
  logType: SubmittalRowData['logType'],
  field: string,
  value: FieldValue,
  reason: string,
): { field: CorrectableField; value: FieldValue } {
  if (!isCorrectableField(logType, field)) throw new FieldNotCorrectableError(field);
  if (reason.trim() === '') throw new CorrectionReasonRequiredError();
  const coerced = coerceFieldValue(field, value);
  if (coerced === undefined) throw new InvalidCorrectionValueError(field);
  return { field, value: coerced };
}
