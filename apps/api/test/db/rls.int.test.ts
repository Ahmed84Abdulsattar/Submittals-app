import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countOf, inTransaction, seedRlsWorld, type Ctx, type Query, type RlsWorld } from './rls-world';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * ADR-0019 (D59 b + c) at the SQL level: raw SQL through the RESTRICTED runtime connection (`db.url`, member of
 * innovo_app), exactly what an injected or forgotten-filter query of the app could run.
 */
describe('row-level security and least privilege (restricted app role)', () => {
  let db: TestDatabase;
  let app: pg.Client;
  let ids: RlsWorld;

  beforeAll(async () => {
    db = await startTestDatabase();
    app = new pg.Client({ connectionString: db.url });
    await app.connect();
  }, 180_000);
  afterAll(async () => {
    await app?.end();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    ids = await seedRlsWorld(db);
  });

  const as = <T>(ctx: Ctx, work: (q: Query) => Promise<T>): Promise<T> => inTransaction(app, ctx, work);
  const projectsOf = async (q: Query, table: string): Promise<string[]> =>
    (await q(`SELECT DISTINCT project_id::text AS p FROM ${table} ORDER BY 1`)).rows.map((r: { p: string }) => r.p).sort();

  it('returns no rows without a context (fail closed)', async () => {
    await as({}, async (q) => {
      for (const table of ['projects', 'submittal_rows', 'source_files', 'users', 'sessions', 'audit_log', 'issues', 'v_kpi_latest',
        'register_rows', 'register_logs'])
        expect(await countOf(q, `SELECT count(*)::int AS n FROM ${table}`), table).toBe(0);
    });
    // Outside any transaction too (the settings of an earlier transaction never survive it).
    expect((await app.query('SELECT count(*)::int AS n FROM submittal_rows')).rows[0].n).toBe(0);
  });

  it('a user of project A cannot read, update or delete project B rows, even with raw SQL', async () => {
    await as({ userId: ids.userA }, async (q) => {
      expect(await projectsOf(q, 'submittal_rows')).toEqual([ids.p1]);
      expect(await projectsOf(q, 'v_submittal_effective')).toEqual([ids.p1]);
      expect(await projectsOf(q, 'source_files')).toEqual([ids.p1]);
      expect(await projectsOf(q, 'v_kpi_latest')).toEqual([ids.p1]);
      expect(await projectsOf(q, 'register_rows')).toEqual([ids.p1]);
      expect(await projectsOf(q, 'register_logs')).toEqual([ids.p1]);
      expect((await q('SELECT id::text FROM projects')).rows.map((r: { id: string }) => r.id)).toEqual([ids.p1]);
      expect((await q("UPDATE submittal_rows SET remarks = 'hacked' WHERE project_id = $1", [ids.p2])).rowCount).toBe(0);
      expect((await q('DELETE FROM comments WHERE project_id = $1', [ids.p2])).rowCount).toBe(0);
      expect((await q('UPDATE projects SET name = $2 WHERE id = $1', [ids.p2, 'renamed'])).rowCount).toBe(0);
      const row = (await q('SELECT id FROM submittal_rows LIMIT 1')).rows[0] as { id: string };
      await expect(
        q('INSERT INTO comments (project_id, submittal_id, author_id, body) VALUES ($1, $2, $3, $4)', [ids.p2, row.id, ids.userA, 'x']),
      ).rejects.toMatchObject({ code: '42501' });
    });
    // A member updates the project's file header, never its administrative columns.
    await as({ userId: ids.userA }, async (q) => {
      expect((await q('UPDATE projects SET name = $2 WHERE id = $1', [ids.p1, 'from the file'])).rowCount).toBe(1);
      await expect(q("UPDATE projects SET status = 'ARCHIVED' WHERE id = $1", [ids.p1])).rejects.toMatchObject({ code: '42501' });
    });
    const p2Rows = await db.prisma.submittalRow.findMany({ where: { projectId: ids.p2 }, select: { remarks: true } });
    expect(p2Rows.every((r) => r.remarks === null)).toBe(true);
  });

  it('PENDING projects stay admin-only, also for members', async () => {
    await as({ userId: ids.userA }, async (q) => {
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM submittal_rows WHERE project_id = $1', [ids.pending])).toBe(0);
    });
  });

  it('an admin (by the users table) and the worker (SYSTEM) see every project', async () => {
    const all = [ids.p1, ids.p2, ids.pending].sort();
    for (const ctx of [{ userId: ids.admin }, { role: 'SYSTEM' }]) {
      await as(ctx, async (q) => {
        expect(await projectsOf(q, 'submittal_rows')).toEqual(all);
        expect(await projectsOf(q, 'v_kpi_latest')).toEqual(all);
        expect(await projectsOf(q, 'register_rows')).toEqual(all);
        expect((await q("UPDATE submittal_rows SET remarks = 'ok'")).rowCount).toBe(6);
      });
    }
    // The role setting is not trusted for users: an engineer claiming ADMIN is still an engineer.
    await as({ userId: ids.userA, role: 'ADMIN' }, async (q) => {
      expect(await projectsOf(q, 'submittal_rows')).toEqual([ids.p1]);
    });
  });

  it('a user cannot promote themselves; company-wide tables are shared', async () => {
    await as({ userId: ids.userA }, async (q) => {
      await expect(q("UPDATE users SET role = 'ADMIN' WHERE id = $1", [ids.userA])).rejects.toMatchObject({ code: '42501' });
    });
    await as({ userId: ids.userA }, async (q) => {
      expect((await q("UPDATE users SET name = 'Me' WHERE id = $1", [ids.userA])).rowCount).toBe(1);
      expect((await q("UPDATE users SET name = 'You' WHERE id = $1", [ids.userB])).rowCount).toBe(0);
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM sessions WHERE user_id <> $1', [ids.userA])).toBe(0);
      await q("INSERT INTO issues (type, title) VALUES ('CONCERN', 'shared')");
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM issues')).toBe(1);
    });
  });

  it('refuses DDL, TRUNCATE and changes to the audit log, whatever the context', async () => {
    const statements = [
      'CREATE TABLE evil (id int)',
      'CREATE TEMP TABLE evil (id int)',
      'ALTER TABLE submittal_rows ADD COLUMN evil int',
      'DROP TABLE comments',
      'TRUNCATE submittal_rows',
      'ALTER TABLE submittal_rows DISABLE ROW LEVEL SECURITY',
      'DROP POLICY submittal_rows_project ON submittal_rows',
      "UPDATE audit_log SET action = 'forged'",
      'DELETE FROM audit_log',
      'DELETE FROM corrections',
      'DELETE FROM kpi_latest_counts',
      'UPDATE log_versions SET version = 1',
      'TRUNCATE register_rows',
      'TRUNCATE register_logs',
      'SELECT * FROM app_private.principals',
    ];
    for (const sql of statements) {
      await as({ userId: ids.admin }, async (q) => {
        await expect(q(sql), sql).rejects.toMatchObject({ code: expect.stringMatching(/^42501$|^42P01$/) });
      });
    }
    await as({ userId: ids.admin }, async (q) => {
      await q("INSERT INTO audit_log (action, entity_type, actor_id) VALUES ('ok', 'test', $1)", [ids.admin]);
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM audit_log')).toBe(2);
    });
  });

  it('a user writes audit entries only as themselves and reads those of their projects', async () => {
    await as({ userId: ids.userA }, async (q) => {
      await expect(
        q("INSERT INTO audit_log (action, entity_type, actor_id) VALUES ('x', 'test', $1)", [ids.admin]),
      ).rejects.toMatchObject({ code: '42501' });
    });
    await as({ userId: ids.userA }, async (q) => {
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM audit_log')).toBe(0);
    });
    await as({ userId: ids.userB }, async (q) => {
      expect(await countOf(q, 'SELECT count(*)::int AS n FROM audit_log')).toBe(1);
    });
  });

  it('the register index (ADR-0029): a reader writes and stamps the logs of their projects, never another project', async () => {
    await as({ userId: ids.userA }, async (q) => {
      expect((await q("UPDATE register_rows SET content_hash = 'x' WHERE project_id = $1", [ids.p2])).rowCount).toBe(0);
      expect((await q('DELETE FROM register_rows WHERE project_id = $1', [ids.p2])).rowCount).toBe(0);
      expect((await q("UPDATE register_logs SET settings_hash = 'x' WHERE project_id = $1", [ids.p2])).rowCount).toBe(0);
      expect((await q("UPDATE register_logs SET settings_hash = 'own' WHERE project_id = $1", [ids.p1])).rowCount).toBe(1);
      expect((await q("UPDATE register_rows SET content_hash = 'own' WHERE project_id = $1", [ids.p1])).rowCount).toBe(2);
    });
    await as({ userId: ids.userA }, async (q) => {
      await expect(q(`INSERT INTO register_logs (project_id, log_type, log_version, settings_hash, business_day, rules_revision,
        filter_values, row_count) VALUES ($1, 'SD', 0, 's', '2026-10-19', 1, '{}', 0)`, [ids.p2])).rejects.toMatchObject({ code: '42501' });
    });
    await as({ userId: ids.userA }, async (q) => {
      // Moving an own row into another project is refused too (WITH CHECK).
      await expect(q('UPDATE register_rows SET project_id = $2 WHERE project_id = $1', [ids.p1, ids.p2]))
        .rejects.toMatchObject({ code: '42501' });
    });
    const granted = await db.prisma.$queryRawUnsafe<{ t: string; ins: boolean; upd: boolean; del: boolean; trunc: boolean }[]>(`
      SELECT t, has_table_privilege('innovo_app', t, 'INSERT') AS ins, has_table_privilege('innovo_app', t, 'UPDATE') AS upd,
        has_table_privilege('innovo_app', t, 'DELETE') AS del, has_table_privilege('innovo_app', t, 'TRUNCATE') AS trunc
      FROM unnest(ARRAY['register_rows', 'register_logs']) t`);
    expect(granted).toEqual(['register_rows', 'register_logs'].map((t) => ({ t, ins: true, upd: true, del: true, trunc: false })));
  });

  it('refresh_kpi_views rebuilds every project whoever calls it; only the admin purge function deletes snapshots', async () => {
    await as({ userId: ids.userA }, async (q) => {
      await q('SELECT refresh_kpi_views()');
    });
    const counted = await db.prisma.$queryRawUnsafe<{ n: number }[]>('SELECT count(DISTINCT project_id)::int AS n FROM kpi_latest_counts');
    expect(counted[0]?.n).toBe(3);

    await db.prisma.monthSnapshot.create({
      data: {
        projectId: ids.p1, logType: 'MS', month: '2026-09', version: 1, trigger: 'CLOSE', closedBy: ids.admin,
        reportDate: new Date('2026-09-30'), rejectionTarget: 0.1, reviewDaysRev0: 14, reviewDaysResubmission: 14,
        kpis: {}, monthlyProgress: {},
      },
    });
    // The old unlock (a setting the client can set) opens nothing any more, for nobody: there is no DELETE grant.
    for (const ctx of [{ userId: ids.userA }, { userId: ids.admin }]) {
      await as(ctx, async (q) => {
        await q("SELECT set_config('app.purge', 'on', true)");
        await expect(q('DELETE FROM month_snapshots WHERE project_id = $1', [ids.p1])).rejects.toMatchObject({ code: '42501' });
      });
    }
    await as({ userId: ids.userA }, async (q) => {
      await expect(q('SELECT app_purge_project_snapshots($1)', [ids.p1])).rejects.toMatchObject({ code: '42501' });
    });
    await as({ userId: ids.admin }, async (q) => {
      expect((await q('SELECT app_purge_project_snapshots($1) AS n', [ids.p1])).rows[0]).toEqual({ n: 1 });
    });
  });

  it('every table has row-level security enabled and forced; the app role owns nothing (R6)', async () => {
    const tables = await db.prisma.$queryRawUnsafe<{ name: string; rls: boolean; forced: boolean }[]>(`
      SELECT c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname NOT LIKE '\\_prisma%'`);
    expect(tables.length).toBeGreaterThan(30);
    expect(tables.filter((t) => !t.rls || !t.forced).map((t) => t.name)).toEqual([]);
    const ungranted = await db.prisma.$queryRawUnsafe<{ name: string }[]>(`
      SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relname NOT LIKE '\\_prisma%'
        AND NOT has_table_privilege('innovo_app', c.oid, 'SELECT')`);
    expect(ungranted).toEqual([]);
    // Migrations ran as the non-superuser migrator login (innovo_migrator in production); the app owns nothing.
    const owners = await db.prisma.$queryRawUnsafe<{ owner: string }[]>(`
      SELECT DISTINCT pg_get_userbyid(c.relowner) AS owner FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'app_private') AND c.relkind IN ('r', 'p', 'v', 'm')`);
    expect(owners).toEqual([{ owner: 'innovo_migrator_test' }]);
  });

  it('pins the search_path of every function and keeps the private schema out of reach (R4)', async () => {
    const unpinned = await db.prisma.$queryRawUnsafe<{ fn: string }[]>(`
      SELECT p.oid::regprocedure::text AS fn FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
        AND NOT coalesce(p.proconfig @> ARRAY['search_path=public, pg_temp'], false)`);
    expect(unpinned).toEqual([]);
    const usage = await db.prisma.$queryRawUnsafe<{ usage: boolean }[]>(
      `SELECT has_schema_privilege('innovo_app', 'app_private', 'USAGE') AS usage`,
    );
    expect(usage[0]?.usage).toBe(false);
  });
});
