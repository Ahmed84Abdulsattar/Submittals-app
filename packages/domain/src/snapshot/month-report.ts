import type { LogType } from '../codes';
import { addDays, addMonths, endOfMonth, monthOf, type IsoDate, type IsoMonth } from '../dates';
import { RecloseReasonRequiredError } from '../errors';

/**
 * The written month-end report of a project (ADR-0010 A4, owner decision 14 Dec 2026). On the 1st a DRAFT is made for
 * the month that just ended: the figures stay live, an admin writes the text and confirms, which freezes figures, text
 * and the month's issues together. A draft nobody confirms is frozen automatically after MONTH_REPORT_CONFIRM_DAYS.
 */
export const MONTH_REPORT_CONFIRM_DAYS = 5;

/**
 * The month a draft is made for on `today`: the one that just ended, during the first MONTH_REPORT_CONFIRM_DAYS days of
 * the next one. Later in the month null: a month still open then (the first use of the app, a project that started in
 * mid-month, a long outage) waits for an admin and is never frozen by itself.
 */
export function draftMonthOf(today: IsoDate): IsoMonth | null {
  return Number(today.slice(8, 10)) > MONTH_REPORT_CONFIRM_DAYS ? null : addMonths(monthOf(today), -1);
}

/** A draft made on the 1st can be confirmed on five days (`lastConfirmDayOf`: the 5th) and is frozen on the 6th. */
export function autoFreezeDateOf(draftedOn: IsoDate): IsoDate {
  return addDays(draftedOn, MONTH_REPORT_CONFIRM_DAYS);
}

export function lastConfirmDayOf(autoFreezeOn: IsoDate): IsoDate {
  return addDays(autoFreezeOn, -1);
}

export function isAutoFreezeDue(autoFreezeOn: IsoDate, today: IsoDate): boolean {
  return today >= autoFreezeOn;
}

/** The day of the automatic freeze is over and the month is still open: the job could not close it. */
export function isAutoFreezeLate(autoFreezeOn: IsoDate, today: IsoDate): boolean {
  return today > autoFreezeOn;
}

/** The parts an admin writes; the issues of the month are listed beside them. */
export interface MonthReportText {
  readonly technicalIssues: string;
  readonly actionsTaken: string;
  readonly impactNotes: string;
}

export const EMPTY_REPORT_TEXT: MonthReportText = { technicalIssues: '', actionsTaken: '', impactNotes: '' };

export function hasReportText(text: MonthReportText): boolean {
  return [text.technicalIssues, text.actionsTaken, text.impactNotes].some((part) => part.trim() !== '');
}

/** A frozen report keeps every version: changing its text makes a new one and needs a reason, like a re-close. */
export function assertReportTextChange(frozen: boolean, reason: string | null): void {
  if (frozen && (reason ?? '').trim() === '') throw new RecloseReasonRequiredError();
}

/** The dates that place an issue in a month. */
export interface DatedIssue {
  /** The day it was raised (date issued, else the day it was entered). */
  readonly raisedOn: IsoDate;
  readonly closedOn: IsoDate | null;
}

/** The issues raised or closed in `month`, oldest first. */
export function issuesOfMonth<T extends DatedIssue>(issues: readonly T[], month: IsoMonth): T[] {
  return issues
    .filter((i) => monthOf(i.raisedOn) === month || (i.closedOn !== null && monthOf(i.closedOn) === month))
    .sort((a, b) => a.raisedOn.localeCompare(b.raisedOn));
}

export type MonthCheckId = 'FILE_SAVED_AFTER_MONTH_END' | 'NO_CONFLICTS' | 'ROWS_REVIEWED' | 'REPORT_WRITTEN';

/** One line of the checklist. `ok: false` is a warning: it never blocks the confirmation or the automatic freeze. */
export interface MonthCheck {
  readonly id: MonthCheckId;
  readonly ok: boolean;
  /** The log the check is about, null for the whole project. */
  readonly logType: LogType | null;
  /** How many are open (conflicts, rows); null when the check is not a count. */
  readonly count: number | null;
}

export interface MonthReadinessInput {
  readonly month: IsoMonth;
  /** The logs that are (or will be) part of the report, with the day their newest file was last saved. */
  readonly logs: readonly { readonly logType: LogType; readonly savedOn: IsoDate | null }[];
  readonly openConflicts: number;
  readonly rowsToReview: number;
  readonly text: MonthReportText;
}

/** The checklist shown before confirming, and stored with the frozen report. */
export function monthReadiness(input: MonthReadinessInput): MonthCheck[] {
  const monthEnd = endOfMonth(input.month);
  const files = input.logs.map(({ logType, savedOn }): MonthCheck => ({
    id: 'FILE_SAVED_AFTER_MONTH_END',
    // A file saved on the last day may still miss that day's changes.
    ok: savedOn !== null && savedOn > monthEnd,
    logType,
    count: null,
  }));
  return [
    ...files,
    { id: 'NO_CONFLICTS', ok: input.openConflicts === 0, logType: null, count: input.openConflicts },
    { id: 'ROWS_REVIEWED', ok: input.rowsToReview === 0, logType: null, count: input.rowsToReview },
    { id: 'REPORT_WRITTEN', ok: hasReportText(input.text), logType: null, count: null },
  ];
}
