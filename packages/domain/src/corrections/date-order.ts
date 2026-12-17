import { daysBetween } from '../dates';
import { ReturnedBeforeSubmittedError } from '../errors';
import type { CorrectableField, SubmittalRowData } from '../submittal';
import type { FieldValue } from './types';

/**
 * A correction of one of the two review dates must leave them in order: the consultant cannot return a submittal before
 * it was submitted. Checked against the effective row (the other date as corrected, else as in the Excel), and only for
 * the date being corrected: a row that comes from the Excel with its dates the wrong way round stays as it is.
 * A date left blank has no order.
 */
export function assertDatesInOrder(
  effective: Pick<SubmittalRowData, 'dateSubmitted' | 'dateReturned'>,
  field: CorrectableField,
  value: FieldValue,
): void {
  if (field !== 'dateSubmitted' && field !== 'dateReturned') return;
  const date = value === null ? null : String(value);
  const dateSubmitted = field === 'dateSubmitted' ? date : effective.dateSubmitted;
  const dateReturned = field === 'dateReturned' ? date : effective.dateReturned;
  if (dateSubmitted === null || dateReturned === null) return;
  if (daysBetween(dateSubmitted, dateReturned) < 0)
    throw new ReturnedBeforeSubmittedError(field, dateSubmitted, dateReturned);
}
