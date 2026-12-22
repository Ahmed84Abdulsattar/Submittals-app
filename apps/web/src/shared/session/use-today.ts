'use client';

import { useAppConfig } from './use-app-config';

/** The calendar day of `now` in an IANA time zone, as YYYY-MM-DD; null for a zone this browser does not know. */
export function dayIn(timeZone: string, now: Date): string | null {
  try {
    // en-CA writes dates as YYYY-MM-DD.
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    return null;
  }
}

/** The browser's own calendar day (not UTC): only until the server has said which zone business days are counted in. */
const localDay = (now: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/**
 * The business day (YYYY-MM-DD): the server counts days in its business time zone (GET /app-config), and "today" here
 * must be the same day, also between midnight and 04:00 in Dubai, when UTC is still on yesterday. The day is worked out
 * from the clock in that zone at each render, so a page left open overnight moves on with it; the server's own `today`
 * is the answer when the zone is unknown to the browser.
 */
export function useToday(now: () => Date = () => new Date()): string {
  const config = useAppConfig();
  const at = now();
  if (!config.data) return localDay(at);
  return dayIn(config.data.businessTimeZone, at) ?? config.data.today;
}
