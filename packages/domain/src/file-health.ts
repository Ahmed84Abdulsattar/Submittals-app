import { daysBetween, type IsoDate } from './dates';

/**
 * How current the figures are: the age of the Excel behind a log, and whether the SharePoint sync still runs.
 * "No new file" has two causes (nobody saved the Excel, or the sync stopped), and different people must act.
 */

/** Days after which an Excel counts as old, when the project sets nothing else. */
export const DEFAULT_EXCEL_AGE_WARNING_DAYS = 7;

export interface ExcelAge {
  /** Whole calendar days since the file was last saved; 0 = today (a clock ahead of ours counts as today). */
  readonly days: number;
  /** More days than the project allows. */
  readonly old: boolean;
}

/** Overdue Days is as old as the last save of the Excel, so a log not saved for longer than `warnAfterDays` is flagged. */
export function excelAgeOf(savedOn: IsoDate, today: IsoDate, warnAfterDays: number): ExcelAge {
  const days = Math.max(0, daysBetween(savedOn, today));
  return { days, old: days > warnAfterDays };
}

/** A check is late after this many poll intervals: one missed poll is nothing, three mean that the sync stopped. */
export const LATE_POLL_INTERVALS = 3;

const MS_PER_MINUTE = 60_000;

/**
 * OK; SIGN_IN = nobody is signed in to SharePoint (or the sign-in ended), so nothing can be read; LATE = the folders were
 * last checked more than three intervals ago; NEVER = not checked since the sync was set up.
 */
export type SyncHealth = 'OK' | 'SIGN_IN' | 'LATE' | 'NEVER';

export interface SyncHealthInput {
  /** The app may read SharePoint: signed in, or no sign-in is needed. */
  readonly signedIn: boolean;
  /** ISO 8601 instant of the last finished check. */
  readonly lastPollAt: string | null;
  readonly pollMinutes: number;
  readonly now: Date;
}

/** Health of a sync that is switched on (a switched-off sync has none). */
export function syncHealthOf(input: SyncHealthInput): SyncHealth {
  if (!input.signedIn) return 'SIGN_IN';
  if (input.lastPollAt === null) return 'NEVER';
  const waited = input.now.getTime() - Date.parse(input.lastPollAt);
  return waited > LATE_POLL_INTERVALS * input.pollMinutes * MS_PER_MINUTE ? 'LATE' : 'OK';
}
