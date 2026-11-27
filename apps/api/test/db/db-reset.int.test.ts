import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * docs/ops/db-reset.sql (clean start after UAT): as the migrator, it drops every object of public and the jobs schema
 * and keeps roles, schemas, grants and default privileges; re-running the migrations gives back exactly the RLS and the
 * grants of a fresh deploy. psql is not needed: its two meta-commands are resolved here as psql would.
 */
const RESET_SQL = resolve(import.meta.dirname, '../../../../docs/ops/db-reset.sql');
const MIGRATIONS = resolve(import.meta.dirname, '../../prisma/migrations');

/** The script as psql sends it with `-v jobs_schema=pgboss`. */
const resetScript = (): string =>
  readFileSync(RESET_SQL, 'utf8')
    .replace(/^\\if[\s\S]*?^\\endif\s*$/m, '')
    .replaceAll(":'jobs_schema'", "'pgboss'");

async function withClient<T>(url: string, work: (c: pg.Client) => Promise<T>, options?: string): Promise<T> {
  const client = new pg.Client({ connectionString: url, ...(options === undefined ? {} : { options }) });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

const STATE_SQL = `
  SELECT
    (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity AND c.relforcerowsecurity) AS forced,
    (SELECT count(*)::int FROM pg_policies WHERE schemaname = 'public') AS policies,
    (SELECT count(*)::int FROM information_schema.role_table_grants WHERE grantee = 'innovo_app') AS grants,
    (SELECT count(*)::int FROM pg_default_acl a JOIN pg_namespace n ON n.oid = a.defaclnamespace WHERE n.nspname = 'pgboss') AS defaults`;

describe('db-reset.sql (clean start)', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
    // The jobs schema as db-roles.sql and `pg-boss migrate` leave it: owned by the migrator, default privileges, a table.
    await withClient(db.ownerUrl, (c) => c.query(`CREATE SCHEMA pgboss AUTHORIZATION innovo_migrator_test;
      ALTER DEFAULT PRIVILEGES FOR ROLE innovo_migrator_test IN SCHEMA pgboss GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO innovo_app;
      GRANT USAGE ON SCHEMA pgboss TO innovo_app`));
    await withClient(db.migratorUrl, (c) => c.query('CREATE TABLE pgboss.job (id int)'));
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  it('drops everything, keeps roles and default privileges, and the migrations restore RLS and grants exactly', async () => {
    const before = await withClient(db.ownerUrl, async (c) => (await c.query(STATE_SQL)).rows[0] as Record<string, number>);
    await db.prisma.user.create({ data: { email: 'gone@innovogroup.com', name: 'G', role: 'ADMIN', passwordHash: 'x' } });
    await db.prisma.$disconnect();

    await withClient(db.migratorUrl, (c) => c.query(resetScript()), '-c app.user_role=SYSTEM');
    const left = await withClient(db.ownerUrl, async (c) => (await c.query(`
      SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'pgboss') AND c.relkind IN ('r', 'p', 'v', 'm', 'S')`)).rows[0] as { n: number });
    expect(left.n).toBe(0);
    const roles = await withClient(db.ownerUrl, async (c) => (await c.query(
      `SELECT count(*)::int AS n FROM pg_roles WHERE rolname IN ('innovo_app', 'innovo_app_test', 'innovo_migrator_test')`)).rows[0] as { n: number });
    expect(roles.n).toBe(3);

    await withClient(db.migratorUrl, async (c) => {
      const folders = readdirSync(MIGRATIONS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
      for (const folder of folders) await c.query(readFileSync(resolve(MIGRATIONS, folder, 'migration.sql'), 'utf8'));
      await c.query('CREATE TABLE pgboss.job (id int)');
    });
    const after = await withClient(db.ownerUrl, async (c) => (await c.query(STATE_SQL)).rows[0] as Record<string, number>);
    expect(after).toEqual(before);
    const jobGrant = await withClient(db.ownerUrl, async (c) => (await c.query(
      `SELECT has_table_privilege('innovo_app', 'pgboss.job', 'INSERT') AS ok`)).rows[0] as { ok: boolean });
    expect(jobGrant.ok).toBe(true);
    const users = await withClient(db.ownerUrl, async (c) => (await c.query('SELECT count(*)::int AS n FROM users')).rows[0] as { n: number });
    expect(users.n).toBe(0);
  });
});
