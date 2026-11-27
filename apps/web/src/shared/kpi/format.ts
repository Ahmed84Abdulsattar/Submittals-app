import { threeLetterMonth } from '@innovo/ui';

const savedFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthShortFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

const shortSavedFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });

const monthStart = (month: string): Date => new Date(`${month}-01T00:00:00Z`);

/** "14 Oct 2026, 14:02" (UTC): when the source Excel file was last saved, shown next to Overdue. */
export function formatSavedAt(iso: string): string {
  return threeLetterMonth(savedFormat.format(new Date(iso)));
}

/** "19 Oct 09:00" (UTC; the zone is named once per page): the Excel saved time beside Overdue (v4 14.3). */
export function formatSavedShort(iso: string): string {
  const date = new Date(iso);
  return `${threeLetterMonth(shortSavedFormat.format(date))} ${timeFormat.format(date)}`;
}

/** Date and time of an ISO date-time, e.g. "14 Oct 2026, 14:02". */
export const formatDateTime = formatSavedAt;

/** "14 Oct 2026" from an ISO date or date-time. */
export function formatDate(iso: string): string {
  return threeLetterMonth(dateFormat.format(new Date(iso)));
}

/** "October 2026" from "2026-10". */
export function formatMonth(month: string): string {
  return monthFormat.format(monthStart(month));
}

/** "Oct 26" from "2026-10", for chart axes. */
export function formatMonthShort(month: string): string {
  return threeLetterMonth(monthShortFormat.format(monthStart(month)));
}
