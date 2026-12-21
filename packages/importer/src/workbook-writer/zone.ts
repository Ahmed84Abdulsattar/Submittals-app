/**
 * Excel cells have no time zone: a date-time cell holds wall-clock digits. These helpers turn an instant into the digits of
 * the business time zone, kept as a Date whose UTC parts are those digits (exceljs writes a Date by its UTC parts).
 */

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;

const formats = new Map<string, Intl.DateTimeFormat>();

function formatIn(timeZone: string): Intl.DateTimeFormat {
  let format = formats.get(timeZone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-GB', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formats.set(timeZone, format);
  }
  return format;
}

/** Throws a RangeError for a time zone the runtime does not know (checked once, before anything is written). */
export function assertTimeZone(timeZone: string): void {
  formatIn(timeZone);
}

/** The wall-clock time of `instant` in `timeZone`, as a Date whose UTC parts are those digits. */
export function wallClock(instant: Date, timeZone: string): Date {
  const parts = Object.fromEntries(formatIn(timeZone).formatToParts(instant).map((p) => [p.type, Number(p.value)]));
  const part = (name: string): number => parts[name] ?? 0;
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second')));
}

/** The calendar day of a Date as UTC midnight (a date-only value travels as midnight UTC). */
export const calendarDay = (date: Date): Date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/** An ISO date-time with Z or an offset ("2026-10-19T05:00:00.000Z"): an instant. Null for anything else. */
export function instantOf(text: string): Date | null {
  if (!ISO_INSTANT.test(text)) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}
