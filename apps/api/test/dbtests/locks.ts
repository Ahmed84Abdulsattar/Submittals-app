import type pg from 'pg';

/** Lock helpers for the D63 concurrency tests: observe who waits on what (pg_stat_activity), poll until it happens. */

/** Number of OTHER backends of this database waiting on a lock of the given kind ('advisory', 'tuple', 'transactionid'). */
export async function waitingOn(observer: pg.Client, kind: string): Promise<number> {
  const { rows } = await observer.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM pg_stat_activity
     WHERE datname = current_database() AND pid <> pg_backend_pid() AND wait_event_type = 'Lock' AND wait_event = $1`,
    [kind],
  );
  return rows[0]?.n ?? 0;
}

/** Polls `condition` every 25 ms until it holds; fails after `timeoutMs` with what was awaited. */
export async function waitFor(condition: () => Promise<boolean>, what: string, timeoutMs = 20_000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await condition()) return;
    await new Promise((done) => setTimeout(done, 25));
  }
  throw new TypeError(`timed out waiting for ${what}`);
}
