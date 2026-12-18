import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countOf, inTransaction, seedRlsWorld, type RlsWorld } from './rls-world';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * ADR-0019 A1 (security review R1-R3): the settings count only on the platform's own logins, SYSTEM only for the
 * worker / migrator, and a request that is not signed in yet (AUTH) reaches only what the sign-in needs.
 */
const HUMAN = 'innovo_human_test';

describe('who may use the row-level security settings (R1-R3)', () => {
  let db: TestDatabase;
  let api: pg.Client;
  let worker: pg.Client;
  let human: pg.Client;
  let ids: RlsWorld;

  beforeAll(async () => {
    db = await startTestDatabase();
    // A person's read-only login (not a member of innovo_app), as the optional break-glass role of the ADR.
    await db.prisma.$executeRawUnsafe(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${HUMAN}') THEN
        CREATE ROLE ${HUMAN} LOGIN PASSWORD '${HUMAN}' NOSUPERUSER NOBYPASSRLS; END IF;
      EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${HUMAN}', current_database()); END $$`);
    await db.prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${HUMAN}`);
    await db.prisma.$executeRawUnsafe(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${HUMAN}`);
    const humanUrl = new URL(db.url);
    humanUrl.username = HUMAN;
    humanUrl.password = HUMAN;
    api = new pg.Client({ connectionString: db.apiUrl });
    worker = new pg.Client({ connectionString: db.url });
    human = new pg.Client({ connectionString: humanUrl.toString() });
    await Promise.all([api, worker, human].map((c) => c.connect()));
  }, 180_000);
  afterAll(async () => {
    await Promise.all([api, worker, human].map((c) => c?.end()));
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    ids = await seedRlsWorld(db);
  });

  const rows = 'SELECT count(*)::int AS n FROM submittal_rows';

  it('R1: a login outside innovo_app gets no rows whatever it sets', async () => {
    for (const ctx of [{ userId: ids.admin, role: 'ADMIN' }, { role: 'SYSTEM' }, { role: 'AUTH' }, { userId: ids.userA }]) {
      await inTransaction(human, ctx, async (q) => {
        for (const table of ['submittal_rows', 'projects', 'users', 'sessions', 'audit_log', 'issues'])
          expect(await countOf(q, `SELECT count(*)::int AS n FROM ${table}`), `${table} ${JSON.stringify(ctx)}`).toBe(0);
      });
    }
    // Plain SET (session level) is no different.
    await human.query("SET app.user_role = 'ADMIN'");
    await human.query(`SET app.user_id = '${ids.admin}'`);
    expect((await human.query(rows)).rows[0].n).toBe(0);
  });

  it('R3: SYSTEM is refused to the api login and honoured for the worker; admins come from the users table', async () => {
    await inTransaction(api, { role: 'SYSTEM' }, async (q) => expect(await countOf(q, rows)).toBe(0));
    await inTransaction(worker, { role: 'SYSTEM' }, async (q) => expect(await countOf(q, rows)).toBe(6));
    await inTransaction(api, { userId: ids.admin }, async (q) => expect(await countOf(q, rows)).toBe(6));
    await inTransaction(api, { userId: ids.userA, role: 'SYSTEM' }, async (q) => expect(await countOf(q, rows)).toBe(2));
    // A disabled admin is nobody.
    await db.prisma.user.update({ where: { id: ids.admin }, data: { status: 'DISABLED' } });
    await inTransaction(api, { userId: ids.admin }, async (q) => expect(await countOf(q, rows)).toBe(0));
    // The KPI refresh still reads every project when the api calls it for a user.
    await inTransaction(api, { userId: ids.userA }, async (q) => q('SELECT refresh_kpi_views()'));
    expect((await db.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT count(DISTINCT project_id)::int AS n FROM kpi_latest_counts'))[0]?.n).toBe(3);
  });

  it('R2: AUTH reads users and changes only their lock-out columns; sessions only through the lookup function', async () => {
    await db.prisma.session.create({ data: { userId: ids.userA, tokenHash: 'hash-a', expiresAt: new Date(Date.now() + 60_000) } });
    await inTransaction(api, { role: 'AUTH' }, async (q) => {
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM users')).toBe(3);
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM sessions')).toBe(0);
      expect(await countOf(q, rows)).toBe(0);
      expect((await q('UPDATE users SET failed_login_count = 1, locked_until = now() WHERE id = $1', [ids.userA])).rowCount).toBe(1);
      const found = await q('SELECT user_id::text AS u, role FROM app_session_by_token_hash($1)', ['hash-a']);
      expect(found.rows).toEqual([{ u: ids.userA, role: 'ENGINEER' }]);
      // The function hands the caller's setting back: still AUTH afterwards.
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM sessions')).toBe(0);
    });
    for (const sql of ["UPDATE users SET name = 'x'", "UPDATE users SET password_hash = 'changed'", "INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, 'h2', now())"]) {
      await inTransaction(api, { role: 'AUTH' }, async (q) => {
        await expect(q(sql, sql.includes('$1') ? [ids.userA] : []), sql).rejects.toMatchObject({ code: '42501' });
      });
    }
    // A signed-in user writes their own session (login creates it after the password check, as the user).
    await inTransaction(api, { userId: ids.userA }, async (q) => {
      await q("INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, 'h3', now() + interval '1 hour')", [ids.userA]);
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM sessions')).toBe(2);
    });
  });
});
