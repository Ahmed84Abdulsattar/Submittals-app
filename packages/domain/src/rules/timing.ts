import { usesShopDrawingTemplate, type Status } from '../codes';
import { addDays, daysBetween, type IsoDate } from '../dates';
import type { ProjectSettings } from '../project';
import type { SubmittalRowData } from '../submittal';
import { statusOf } from './revision';

type ReviewDays = Pick<ProjectSettings, 'reviewDaysRev0' | 'reviewDaysResubmission'>;

/** Review period (docs/05 §4 rule 3): Rev 0 / blank -> Rev 0 days (I4), otherwise resubmission days (I5). */
export function reviewPeriodOf(row: Pick<SubmittalRowData, 'rev'>, settings: ReviewDays): number {
  return row.rev === 0 ? settings.reviewDaysRev0 : settings.reviewDaysResubmission;
}

/** Due date (rule 4) = Date Submitted + review period; null when not submitted. */
export function dueDateOf(
  row: Pick<SubmittalRowData, 'rev' | 'dateSubmitted'>,
  settings: ReviewDays,
): IsoDate | null {
  if (row.dateSubmitted === null) return null;
  return addDays(row.dateSubmitted, reviewPeriodOf(row, settings));
}

/**
 * Days under review (rule 5) = (Date Returned or today) − Date Submitted; null when not submitted. Never negative: a
 * negative result (returned before submitted, submitted after today) is null, not 0 (ADR-0005 A2).
 */
export function daysUnderReview(
  row: Pick<SubmittalRowData, 'dateSubmitted' | 'dateReturned'>,
  today: IsoDate,
): number | null {
  if (row.dateSubmitted === null) return null;
  const days = daysBetween(row.dateSubmitted, row.dateReturned ?? today);
  return days < 0 ? null : days;
}

/**
 * Submission delay (rule 7, the template formula): Date Submitted − Planned; while not submitted, today − Planned only
 * when today is after Planned; otherwise null. Null without a planned date. May be negative (submitted early).
 */
export function submissionDelay(
  row: Pick<SubmittalRowData, 'plannedSubmissionDate' | 'dateSubmitted'>,
  today: IsoDate,
): number | null {
  if (row.plannedSubmissionDate === null) return null;
  if (row.dateSubmitted !== null) return daysBetween(row.plannedSubmissionDate, row.dateSubmitted);
  const late = daysBetween(row.plannedSubmissionDate, today);
  return late > 0 ? late : null;
}

type OverdueFields = Pick<
  SubmittalRowData,
  'rev' | 'dateSubmitted' | 'dateReturned' | 'consultantCode' | 'plannedSubmissionDate'
>;

/** Days past the review period while with the consultant, as the template's formula computes it (0 when not overdue). */
function daysPastReview(row: OverdueFields, settings: ReviewDays, today: IsoDate): number {
  if (row.dateSubmitted === null || row.dateReturned !== null) return 0;
  const over = daysBetween(row.dateSubmitted, today) - reviewPeriodOf(row, settings);
  return over > 0 ? over : 0;
}

/**
 * Overdue Days of a legacy row (ADR-0011: no Overdue Days column): today − Date Submitted − review period, only for status
 * UR (submitted, not returned, no code) and only when > 0; else 0. Unified rows never use this (read as-is, ADR-0007 §4).
 */
export function calculatedOverdueDays(
  row: OverdueFields,
  settings: ReviewDays,
  today: IsoDate,
): number {
  if (statusOf(row) !== 'UR') return 0;
  return daysPastReview(row, settings, today);
}

/**
 * OVERDUE_MISSING hint (ADR-0007 C1): a unified UR row whose Overdue Days cell was blank / non-numeric (read as 0)
 * although Date Submitted + review period < today. `cellBlank` = the importer saw no number in the cell.
 */
export function overdueMissing(
  row: OverdueFields,
  cellBlank: boolean,
  settings: ReviewDays,
  today: IsoDate,
): boolean {
  return cellBlank && statusOf(row) === 'UR' && daysPastReview(row, settings, today) > 0;
}

/** Clear copy reminder (rule 9, SD template: SD and AB): a latest row with status B and Clear Copy not "Y". */
export function clearCopyReminder(
  row: Pick<SubmittalRowData, 'logType' | 'clearCopy'>,
  status: Status | null,
  latest: boolean,
): boolean {
  return (
    usesShopDrawingTemplate(row.logType) &&
    latest &&
    status === 'B' &&
    row.clearCopy?.trim().toUpperCase() !== 'Y'
  );
}
