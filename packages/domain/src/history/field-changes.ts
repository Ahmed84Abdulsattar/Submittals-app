import { fieldValueOf, sameFieldValue } from '../corrections/values';
import type { FieldValue } from '../corrections/types';
import { CORRECTABLE_FIELDS, type CorrectableField, type SubmittalRowData } from '../submittal';

/** One input column whose Excel value differs between two versions of a row. */
export interface FieldChange {
  readonly field: CorrectableField;
  readonly oldValue: FieldValue;
  readonly newValue: FieldValue;
}

/**
 * What a sync changed in a row (ADR-0024): the input columns of its template only. Overdue Days is left out, as it moves
 * every day without anybody typing. Blank = blank and text differing only in case or outer spaces is not a change.
 */
export function fieldChangesOf(before: SubmittalRowData, after: SubmittalRowData): FieldChange[] {
  return CORRECTABLE_FIELDS[after.logType]
    .filter((field) => field !== 'overdueDays')
    .map((field) => ({ field, oldValue: fieldValueOf(before, field), newValue: fieldValueOf(after, field) }))
    .filter((c) => !sameFieldValue(c.oldValue, c.newValue));
}
