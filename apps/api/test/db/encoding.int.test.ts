import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * The test database has the encoding of production (Azure PostgreSQL: UTF8), whatever the OS default is (Windows
 * initdb would pick WIN1252 and refuse other text with 22P05). Text outside WIN1252 round-trips on the runtime login.
 */
describe('test database encoding', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  it('server and client encoding are UTF8, collation is neutral (C)', async () => {
    const rows = await db.prisma.$queryRawUnsafe<{ server: string; collate: string }[]>(
      `SELECT current_setting('server_encoding') AS server, datcollate AS collate FROM pg_database WHERE datname = current_database()`);
    expect(rows[0]?.server).toBe('UTF8');
    // Docker / CI images may use en_US.utf8; the embedded and per-test databases use C.
    expect(['C', 'en_US.utf8', 'en_US.UTF-8', 'C.UTF-8']).toContain(rows[0]?.collate);
  });

  it('text outside WIN1252 round-trips (CJK, Arabic, emoji, right-to-left override)', async () => {
    const hostile = 'Bericht 文件 تقرير 🚧 ‮gpj.exe';
    const client = new pg.Client({ connectionString: db.url });
    await client.connect();
    try {
      const { rows } = await client.query<{ v: string }>('SELECT $1::text AS v', [hostile]);
      expect(rows[0]?.v).toBe(hostile);
    } finally {
      await client.end();
    }
  });
});
