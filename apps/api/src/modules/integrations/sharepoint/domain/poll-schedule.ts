/**
 * Cron expression (business time zone) for "every N minutes", N from SHAREPOINT_POLL_MINUTES (1..1440).
 * Cron cannot express every interval exactly: up to 59 it is every N minutes; beyond that the interval is rounded
 * to whole hours (at least 1).
 */
export function pollCron(minutes: number): string {
  const n = Math.max(1, Math.floor(minutes));
  if (n < 60) return `*/${n} * * * *`;
  const hours = Math.min(24, Math.max(1, Math.round(n / 60)));
  return hours >= 24 ? '0 0 * * *' : `0 */${hours} * * *`;
}
