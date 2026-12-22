import { MS_PER_DAY } from '@innovo/domain';

/** One calendar day in milliseconds (calendar arithmetic on midnight UTC, never on local instants); one number, in the domain. */
export const DAY_MS = MS_PER_DAY;

const PARTS = ['year', 'month', 'day', 'hour', 'minute', 'second'] as const;

/** How far the zone's wall clock is ahead of UTC at `instant` (Asia/Dubai: +4 h), in milliseconds. */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = new Map(format.formatToParts(instant).map((p) => [p.type, Number(p.value)]));
  const [year, month, day, hour, minute, second] = PARTS.map((type) => parts.get(type) ?? 0);
  const wall = Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0, second ?? 0);
  return wall - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant the business day `YYYY-MM-DD` begins in `timeZone` (00:00 there). */
export function startOfDayIn(day: string, timeZone: string): Date {
  const midnightUtc = Date.parse(`${day}T00:00:00.000Z`);
  // Twice: the offset at the first guess may differ from the offset at midnight itself (a daylight-saving change).
  const first = midnightUtc - zoneOffsetMs(new Date(midnightUtc), timeZone);
  return new Date(midnightUtc - zoneOffsetMs(new Date(first), timeZone));
}

/** The calendar day after `day` (`YYYY-MM-DD`). */
const nextDay = (day: string): string => new Date(Date.parse(`${day}T00:00:00.000Z`) + DAY_MS).toISOString().slice(0, 10);

/**
 * A filter "from day A to day B" (both inclusive, business days in `timeZone`) as instants: from the start of A to the
 * last millisecond of B. A missing end stays open.
 */
export function instantsOfDays(
  from: string | undefined,
  to: string | undefined,
  timeZone: string,
): { readonly from?: Date; readonly to?: Date } {
  return {
    ...(from === undefined ? {} : { from: startOfDayIn(from, timeZone) }),
    ...(to === undefined ? {} : { to: new Date(startOfDayIn(nextDay(to), timeZone).getTime() - 1) }),
  };
}
