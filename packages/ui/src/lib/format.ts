/**
 * The one display-format helper (docs/design/v2-direction.md section 14.2). Formatting only: every rate, count and
 * day value is computed in packages/domain and arrives from the API. UK style, no thin spaces (U+2009 / U+202F / U+2007
 * are not in the bundled Poppins subset); U+2212 minus and U+00B7 middle dot are, so they are used.
 */

/** Shown for a rate whose base is zero: never 0 % or 100 % (docs/05 section 10.9). */
export const NO_RATE = '–';
/** U+2212, the real minus sign. */
export const MINUS = '−';
/** U+00B7 between parts: "19 Oct 2026 · 09:00", "SD 62 · MS 64". */
export const DOT = ' · ';
/** No-break space between a number and its unit ("12 d"), so they never wrap apart. */
export const NBSP = ' ';

export type FigureFormat = 'percent' | 'count' | 'days' | 'delta';

const count = new Intl.NumberFormat('en-GB');
const fixed = (precision: number) =>
  new Intl.NumberFormat('en-GB', { minimumFractionDigits: precision, maximumFractionDigits: precision });
const fixedCache = new Map<number, Intl.NumberFormat>();
function fixedFormat(precision: number): Intl.NumberFormat {
  let f = fixedCache.get(precision);
  if (!f) fixedCache.set(precision, (f = fixed(precision)));
  return f;
}

const isNumber = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** A fraction (0.5634) as "56.3%"; null (zero base) as "–". */
export function formatPercent(fraction: number | null | undefined, precision = 1): string {
  if (!isNumber(fraction)) return NO_RATE;
  return `${fixedFormat(precision).format(fraction * 100)}%`;
}

const percentTrim = new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1 });

/**
 * Up to one decimal, no forced zero: "10%", "60%", "95.2%"; null as "–". For a setting (the rejection target) and the
 * Excel-style tables and checks, where the template itself shows "60%".
 */
export function formatPercentTrim(fraction: number | null | undefined): string {
  return isNumber(fraction) ? percentTrim.format(fraction) : NO_RATE;
}

/** Kept name: a rate from the API (unrounded fraction) as "62.5%". */
export const formatRate = (fraction: number | null | undefined): string => formatPercent(fraction, 1);

/** Axis ticks: whole percent of a 0-100 value, "25%". */
export const formatAxisPercent = (value: number): string => `${Math.round(value)}%`;

/** Counts: "1,240". Negative counts use the real minus. */
export function formatCount(value: number): string {
  const text = count.format(Math.abs(value));
  return value < 0 ? `${MINUS}${text}` : text;
}

/** "25 of 40" as plain text (the `CountOf` component sets the numbers at 500 and "of" at 400 muted). */
export function formatCountOf(value: number, base: number): string {
  return `${formatCount(value)} of ${formatCount(base)}`;
}

/** Signed change: "+440", "−3", "0". */
export function formatDelta(value: number): string {
  if (value === 0) return '0';
  return value > 0 ? `+${count.format(value)}` : `${MINUS}${count.format(-value)}`;
}

/** Days in state or overdue: "12 d" (no-break space). */
export const formatDays = (value: number): string => `${formatCount(value)}${NBSP}d`;

/** The format behind a `Figure`: same output as the helpers above, at a chosen precision. */
export function formatFigure(value: number | null, format: FigureFormat, precision?: number): string {
  if (format === 'percent') return formatPercent(value, precision ?? 1);
  if (!isNumber(value)) return NO_RATE;
  const rounded = precision ? Number(value.toFixed(precision)) : Math.round(value);
  if (format === 'delta') return formatDelta(rounded);
  if (format === 'days') return formatDays(rounded);
  return precision ? fixedFormat(precision).format(rounded) : formatCount(rounded);
}

export interface DateFormatOptions {
  /** IANA zone; the zone is printed once per page caption (`formatTimeZone`), never per row. Default: `setDefaultTimeZone`. */
  timeZone?: string;
}

/** The zone instants are shown in when a call names none: UTC until the app sets its business zone. */
let defaultZone = 'UTC';

/** True for an IANA zone this runtime knows. */
function isKnownZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Sets the zone every date and time is shown in when a call names none (the app's business zone, e.g. Asia/Dubai).
 * A zone this runtime does not know is ignored, so the times stay in the zone they were in and its label stays true.
 */
export function setDefaultTimeZone(zone: string): void {
  if (zone !== defaultZone && isKnownZone(zone)) defaultZone = zone;
}

/** The zone a call without `timeZone` uses. */
export const defaultTimeZone = (): string => defaultZone;

const dateParts = (zone: string, withYear: boolean) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: zone,
  });
const timeParts = (zone: string) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone });

const toDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));
const isValid = (date: Date): boolean => !Number.isNaN(date.getTime());

/**
 * A date-only value ("2026-10-19") is a calendar day, not a moment: it is read as UTC midnight and printed in UTC, so
 * no zone moves it to the day before or after. Moments are printed in the requested or the default zone.
 */
const zoneFor = (value: Date | string, options: DateFormatOptions): string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? 'UTC' : (options.timeZone ?? defaultZone);

/**
 * en-GB CLDR writes September short as "Sept"; every other month is three letters. One width for axes and dates
 * ("Sep 26" beside "Oct 26", audit D54).
 */
export const threeLetterMonth = (text: string): string => text.replace(/\bSept\b/, 'Sep');

/** "19 Oct 2026". A text that is not a date is shown as given. */
export function formatDate(value: Date | string, options: DateFormatOptions = {}): string {
  const date = toDate(value);
  return isValid(date) ? threeLetterMonth(dateParts(zoneFor(value, options), true).format(date)) : String(value);
}

/** "25 May": dates inside one cell of a known year ("25 May · 15 Jun"). */
export function formatShortDate(value: Date | string, options: DateFormatOptions = {}): string {
  const date = toDate(value);
  return isValid(date) ? threeLetterMonth(dateParts(zoneFor(value, options), false).format(date)) : String(value);
}

/** "19 Oct 2026 · 09:00". */
export function formatDateTime(value: Date | string, options: DateFormatOptions = {}): string {
  const zone = zoneFor(value, options);
  const date = toDate(value);
  if (!isValid(date)) return String(value);
  return `${formatDate(date, { timeZone: zone })}${DOT}${timeParts(zone).format(date)}`;
}

const monthLong = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthShortYear = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
/** A calendar month "2026-10" is not a moment: it is read and printed in UTC, so no zone moves it. */
const monthStart = (month: string): Date => new Date(`${month}-01T00:00:00Z`);

/** "October 2026" from "2026-10". */
export const formatMonth = (month: string): string => monthLong.format(monthStart(month));

/** "Oct 26" from "2026-10", for chart axes and column heads. */
export const formatMonthShort = (month: string): string => threeLetterMonth(monthShortYear.format(monthStart(month)));

/** The place of an IANA zone: "Asia/Dubai" is "Dubai", "America/Argentina/Buenos_Aires" is "Buenos Aires", "UTC" stays. */
const placeOf = (zone: string): string => (zone.split('/').pop() ?? zone).replace(/_/g, ' ');

/** The page caption that names the zone once: "Times in Dubai" (the default zone unless one is given). */
export const formatTimeZone = (zone: string = defaultZone): string => `Times in ${placeOf(zone)}`;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Lists: "just now", "5 min ago", "3 h ago", "31 d ago" (absolute time goes in a tooltip). Future: "in 2 d". */
export function formatRelative(value: Date | string, now: Date = new Date()): string {
  const diff = now.getTime() - toDate(value).getTime();
  const abs = Math.abs(diff);
  if (abs < MINUTE) return 'just now';
  const [n, unit] =
    abs < HOUR ? [Math.floor(abs / MINUTE), 'min'] : abs < DAY ? [Math.floor(abs / HOUR), 'h'] : [Math.floor(abs / DAY), 'd'];
  const text = `${n}${NBSP}${unit}`;
  return diff >= 0 ? `${text} ago` : `in ${text}`;
}
