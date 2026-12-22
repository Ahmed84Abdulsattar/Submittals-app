import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient } from '../../src/database';
import type { PrismaClient } from '../../src/database/generated/client';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { withClient } from '../support/pg-client';

const INSTANT = '2020-01-01T00:00:00.000Z';
const EPOCH = Date.parse(INSTANT) / 1000;

/**
 * The app's database client keeps instants exact on a server whose time zone is not UTC (an on-premise or local
 * PostgreSQL set to Asia/Dubai). The pg adapter writes a DateTime as UTC clock time without a zone and reads
 * timestamptz without its offset, so without a UTC session every stored time and every now() was 4 hours off.
 * CI's PostgreSQL runs in UTC, so this test sets the database to Dubai time itself.
 */
describe('instants on a database in another time zone', () => {
  let db: TestDatabase;
  let client: PrismaClient;
  let database = '';

  beforeAll(async () => {
    db = await startTestDatabase();
    await withClient(db.ownerUrl, async (c) => {
      const { rows } = await c.query<{ name: string }>('SELECT current_database() AS name');
      database = rows[0]?.name ?? '';
      await c.query(`ALTER DATABASE "${database}" SET timezone TO 'Asia/Dubai'`);
    });
    client = createPrismaClient(db.ownerUrl);
    await client.$connect();
  }, 180_000);
  afterAll(async () => {
    await client?.$disconnect();
    // A shared database (TEST_DATABASE_URL) must not keep Dubai time for the files that run after this one.
    if (database !== '') await withClient(db.ownerUrl, (c) => c.query(`ALTER DATABASE "${database}" RESET timezone`));
    await db?.stop();
  });

  it('the database really is in Dubai time for other connections', async () => {
    const zone = await withClient(db.ownerUrl, async (c) => (await c.query<{ tz: string }>("SELECT current_setting('TimeZone') AS tz")).rows[0]?.tz);
    expect(zone).toBe('Asia/Dubai');
  });

  it('reads a stored instant as it is', async () => {
    const [row] = await client.$queryRaw<{ v: Date }[]>`SELECT ${INSTANT}::timestamptz AS v`;
    expect(row?.v.toISOString()).toBe(INSTANT);
  });

  it('writes an instant as it is, and now() is the real time', async () => {
    const [row] = await client.$queryRaw<{ e: number; now: Date }[]>`SELECT extract(epoch FROM ${new Date(INSTANT)}::timestamptz)::float8 AS e, now() AS now`;
    expect(row?.e).toBe(EPOCH);
    expect(Math.abs((row?.now.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
  });
});
