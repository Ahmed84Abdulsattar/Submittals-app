import {
  CreateCorrectionSchema,
  ResolveCorrectionSchema,
  WithdrawCorrectionSchema,
  type CorrectionValue,
  type CreateCorrection,
  type ResolveCorrection,
  type WithdrawCorrection,
} from '@innovo/contracts';
import { ApiError } from '@/shared/api';
import { registerMessages } from '../messages';
import type { FieldKind } from './fields';
import { dateOrDash } from './labels';

const text = registerMessages.correct;

/** The form holds text; this turns it into the typed value the API takes (blank clears the field). */
export function toCorrectionValue(kind: FieldKind, draft: string): CorrectionValue | undefined {
  const trimmed = draft.trim();
  if (trimmed === '') return null;
  if (kind !== 'count') return trimmed;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

export interface CorrectionDraft {
  field: string;
  kind: FieldKind;
  value: string;
  reason: string;
}

export type CorrectionChecked =
  | { ok: true; input: CreateCorrection }
  | { ok: false; errors: { value?: string; reason?: string } };

/** Checks the draft with the API's own schema, so the form and the server agree. */
export function checkCorrection(draft: CorrectionDraft): CorrectionChecked {
  const value = toCorrectionValue(draft.kind, draft.value);
  if (value === undefined) return { ok: false, errors: { value: text.invalidValue } };
  const parsed = CreateCorrectionSchema.safeParse({ field: draft.field, value, reason: draft.reason });
  if (parsed.success) return { ok: true, input: parsed.data };
  return { ok: false, errors: { reason: text.reasonInvalid } };
}

/** The reason of a withdrawal, checked with the API's schema. */
export function checkWithdrawal(reason: string): { input: WithdrawCorrection } | { error: string } {
  const parsed = WithdrawCorrectionSchema.safeParse({ reason });
  return parsed.success ? { input: parsed.data } : { error: registerMessages.withdraw.reasonInvalid };
}

/** A conflict decision with its optional note, checked with the API's schema. */
export function checkResolution(
  decision: ResolveCorrection['decision'],
  note: string,
): ResolveCorrection | null {
  const trimmed = note.trim();
  const parsed = ResolveCorrectionSchema.safeParse({ decision, ...(trimmed ? { reason: trimmed } : {}) });
  return parsed.success ? parsed.data : null;
}

/**
 * The message at the value field when the API refuses the order of the two review dates, naming the other date as the
 * row shows it; undefined for every other failure. The rule itself is in packages/domain (assertDatesInOrder).
 */
export function dateOrderMessage(
  error: unknown,
  field: string,
  row: { dateSubmitted: string | null; dateReturned: string | null },
): string | undefined {
  if (!(error instanceof ApiError) || error.reason.code !== 'RETURNED_BEFORE_SUBMITTED') return undefined;
  const say = text.returnedBeforeSubmitted;
  return field === 'dateSubmitted' ? say.dateSubmitted(dateOrDash(row.dateReturned)) : say.dateReturned(dateOrDash(row.dateSubmitted));
}

/** What to tell the Technical Manager when a correction write fails (never raw server text). */
export function correctionErrorMessage(error: unknown): string {
  const known = text.errors;
  if (error instanceof ApiError) {
    if (error.code === 'LOG_EDITS_DISABLED') return known.LOG_EDITS_DISABLED;
    if (error.code === 'FIELD_NOT_CORRECTABLE') return known.FIELD_NOT_CORRECTABLE;
    if (error.code === 'CONFLICT') return known.CONFLICT;
    if (error.code === 'SYNC_IN_PROGRESS') return known.SYNC_IN_PROGRESS;
    if (error.status === 403) return known.FORBIDDEN;
  }
  return known.fallback;
}
