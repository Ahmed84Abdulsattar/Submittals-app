import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { countOf, inTransaction, seedRlsWorld, type RlsWorld } from '../db/rls-world';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

/**
 * The owner's "can someone reach the database from the browser's dev tools?" (D59) and A01/A04 defence in depth
 * (penetration test, D63). The browser only ever talks to /api (the bundle scan was removed with the demo build, ADR-0028, risk R-SEC3); here:
 *  - a database login outside the app roles, even one granted SELECT on everything, setting app.user_role = 'ADMIN',
 *    reads 0 rows from EVERY row-level-security table (extends R1 in test/db/rls-roles.int.test.ts, which
 *    checks 6 tables);
 *  - a login with no grant cannot even connect (CONNECT revoked from PUBLIC, docs/ops/db-roles.sql);
 *  - the API's own login, if an injection ever ran SQL, cannot escalate: no SET ROLE, no SYSTEM, no DDL, no RLS off,
 *    no superuser files / programs, no password hashes of the cluster;
 *  - the deployment never publishes PostgreSQL: no host port in docker-compose.prod.yml, private access + TLS on Azure.
 */
const INTRUDER = 'pen_intruder_test';
const READER = 'pen_reader_test';
const REPO = resolve(import.meta.dirname, '../../../..');

const loginUrl = (base: string, user: string): string => {
  const url = new URL(base);
  url.username = user;
  url.password = user;
  return url.toString();
};

describe('direct database access with stolen or guessed settings (A01, A04)', () => {
  let db: TestDatabase;
  let ids: RlsWorld;
  let reader: pg.Client;
  let api: pg.Client;
  let rlsTables: string[];

  beforeAll(async () => {
    db = await startTestDatabase();
    ids = await seedRlsWorld(db);
    for (const role of [INTRUDER, READER])
      await db.prisma.$executeRawUnsafe(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN
        CREATE ROLE ${role} LOGIN PASSWORD '${role}' NOSUPERUSER NOBYPASSRLS; END IF; END $$`);
    await db.prisma.$executeRawUnsafe(`DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO ${READER}', current_database()); END $$`);
    await db.prisma.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${READER}`);
    await db.prisma.$executeRawUnsafe(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${READER}`);
    reader = new pg.Client({ connectionString: loginUrl(db.url, READER) });
    api = new pg.Client({ connectionString: db.apiUrl });
    await Promise.all([reader.connect(), api.connect()]);
    const tables = await db.prisma.$queryRawUnsafe<{ tablename: string }[]>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND rowsecurity AND tablename NOT LIKE '\\_prisma%' ORDER BY 1",
    );
    rlsTables = tables.map((t) => t.tablename);
  }, 180_000);
  afterAll(async () => {
    await Promise.all([reader, api].map((c) => c?.end()));
    await db?.stop();
  });

  it('a login without grants cannot connect at all', async () => {
    const intruder = new pg.Client({ connectionString: loginUrl(db.url, INTRUDER) });
    await expect(intruder.connect()).rejects.toThrow(/permission denied for database|not permitted/i);
    await intruder.end().catch(() => undefined);
  });

  it("a login outside innovo_app with SELECT on everything reads 0 rows from every RLS table, whatever it sets", async () => {
    expect(rlsTables.length).toBeGreaterThan(25);
    const contexts = [{ userId: ids.admin, role: 'ADMIN' }, { role: 'SYSTEM' }, { role: 'MIGRATOR' }, { userId: ids.userA, role: 'ENGINEER' }];
    for (const ctx of contexts) {
      await inTransaction(reader, ctx, async (q) => {
        for (const table of rlsTables) expect(await countOf(q, `SELECT count(*)::int AS n FROM "${table}"`), `${table} ${JSON.stringify(ctx)}`).toBe(0);
      });
    }
    await reader.query("SET app.user_role = 'ADMIN'");
    await reader.query(`SET app.user_id = '${ids.admin}'`);
    expect((await reader.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(0);
  });

  it("the API's own login: a forged ADMIN role gives an engineer only their project; SYSTEM is refused", async () => {
    await inTransaction(api, { userId: ids.userA, role: 'ADMIN' }, async (q) => {
      const projects = await q('SELECT id FROM projects ORDER BY id');
      expect(projects.rows.map((r: { id: string }) => r.id).sort()).toEqual([ids.p1].sort());
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM submittal_rows WHERE project_id = $1', [ids.p2])).toBe(0);
    });
    // SYSTEM counts only on the worker's login (R3): on the api login it reads nothing, though the rows exist.
    const all = await db.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT count(*)::int AS n FROM submittal_rows');
    expect(all[0]?.n).toBeGreaterThan(0);
    await inTransaction(api, { role: 'SYSTEM' }, async (q) => expect(await countOf(q, 'SELECT count(*)::int AS n FROM submittal_rows')).toBe(0));
    await api.query('BEGIN');
    await api.query("SELECT set_config('app.user_role', 'SYSTEM', true)");
    expect((await api.query('SELECT count(*)::int AS n FROM submittal_rows')).rows[0].n).toBe(0);
    await api.query('ROLLBACK');
  });

  it("the API's own login cannot escalate, change the schema, turn RLS off or reach the server", async () => {
    const attempts = [
      'SET ROLE innovo_migrator', 'SET ROLE innovo_worker', 'SET ROLE postgres', 'SET SESSION AUTHORIZATION innovo_migrator_test',
      'ALTER TABLE submittal_rows DISABLE ROW LEVEL SECURITY', 'ALTER TABLE submittal_rows NO FORCE ROW LEVEL SECURITY',
      'DROP POLICY "projects_read" ON projects', 'CREATE TABLE pen_x (id int)', 'DROP TABLE users', 'TRUNCATE submittal_rows',
      "CREATE ROLE pen_evil LOGIN SUPERUSER PASSWORD 'x'", 'ALTER ROLE innovo_api_test BYPASSRLS', 'CREATE EXTENSION IF NOT EXISTS dblink',
      "COPY (SELECT 1) TO PROGRAM 'id'", "SELECT pg_read_file('postgresql.conf')", "SELECT lo_import('/etc/passwd')",
      'SELECT rolpassword FROM pg_authid', `GRANT innovo_migrator TO innovo_api_test`,
    ];
    const failures: string[] = [];
    for (const sql of attempts) {
      await api.query('BEGIN');
      try {
        await api.query(sql);
        failures.push(sql);
      } catch {
        // refused, as it must be
      } finally {
        await api.query('ROLLBACK');
      }
    }
    expect(failures).toEqual([]);
  });

  it('the deployment never publishes PostgreSQL: no host port in compose, private access and TLS on Azure', () => {
    const compose = readFileSync(resolve(REPO, 'docker-compose.prod.yml'), 'utf8');
    const postgres = /\n {2}postgres:\n((?: {4}.*\n|\s*\n)+)/.exec(compose.replace(/\r/g, ''))?.[1] ?? '';
    expect(postgres).toContain('postgres:16');
    expect(postgres).not.toMatch(/^\s+ports:/m);
    expect(compose).not.toMatch(/['"]?\d*:?5432:5432['"]?/);
    const published = [...compose.matchAll(/ports:\s*\n((?:\s+- .+\n)+)/g)].map((m) => m[1] ?? '').join('');
    expect(published).not.toMatch(/5432/);
    const bicep = readFileSync(resolve(REPO, 'infra/azure/modules/postgres.bicep'), 'utf8');
    expect(bicep).toMatch(/publicNetworkAccess:\s*'Disabled'/);
    expect(bicep).toMatch(/delegatedSubnetResourceId/);
    expect(bicep).toMatch(/require_secure_transport/);
  });
});
