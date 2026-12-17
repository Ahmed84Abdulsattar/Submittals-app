import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { failureOf, ID, insertWorld } from './world';

/**
 * "Database testing / data integrity" (D63): every trigger of the schema (16) is exercised, and the append-only
 * tables are attacked as the superuser, the owner (migrator) and the runtime role. The trigger list is read from the
 * catalog, so a new trigger without a test here fails the first assertion. Every probe runs in its own transaction that
 * is rolled back, so the world stays as inserted and no client holds locks another one waits for.
 */
const TESTED_TRIGGERS = [
  'audit_log.audit_log_append_only', 'corrections.corrections_no_delete', 'discipline_variants.discipline_variants_check',
  'disciplines.disciplines_code_not_variant', 'lessons.lessons_search_text',
  'month_report_versions.month_report_versions_append_only', 'month_snapshot_rows.month_snapshot_rows_append_only',
  'month_snapshots.month_snapshots_append_only', 'project_images.project_images_version',
  'projects.projects_guard_privileged_columns', 'subcontractor_aliases.subcontractor_aliases_one_step', 'submittal_changes.submittal_changes_append_only',
  'submittal_rows.submittal_rows_search_text', 'users.users_clear_principals',
  'users.users_guard_privileged_columns', 'users.users_sync_principal',
];

type Who = 'su' | 'migrator' | 'app';
/** The runtime role acts as the Technical Manager (member of the project); the migrator as SYSTEM (FORCEd RLS). */
const CONTEXT: Record<Who, string> = {
  su: 'SELECT 1',
  migrator: `SELECT set_config('app.user_role', 'SYSTEM', true)`,
  app: `SELECT set_config('app.user_id', '${ID.user}', true), set_config('app.user_role', 'TECHNICAL_MANAGER', true)`,
};

describe('data integrity: every trigger and the append-only tables (D63)', () => {
  let db: TestDatabase;
  const clients = {} as Record<Who, pg.Client>;

  beforeAll(async () => {
    db = await startTestDatabase();
    await insertWorld(db.ownerUrl);
    const urls: Record<Who, string> = { su: db.ownerUrl, migrator: db.migratorUrl, app: db.url };
    for (const who of Object.keys(urls) as Who[]) {
      clients[who] = new pg.Client({ connectionString: urls[who] });
      await clients[who].connect();
    }
  }, 180_000);
  afterAll(async () => {
    for (const c of Object.values(clients)) await c.end();
    await db?.stop();
  });

  /** Runs `work` in a transaction of `who` (with its context) and rolls it back. */
  async function inTx<T>(who: Who, work: (c: pg.Client) => Promise<T>): Promise<T> {
    const c = clients[who];
    await c.query('BEGIN');
    try {
      await c.query(CONTEXT[who]);
      return await work(c);
    } finally {
      await c.query('ROLLBACK');
    }
  }
  const codeOf = async (who: Who, sql: string) => (await inTx(who, (c) => failureOf(c, sql)))?.code ?? null;
  const rowCount = (who: Who, sql: string) => inTx(who, async (c) => (await c.query(sql)).rowCount);

  it('the catalog has exactly the triggers tested here, all enabled', async () => {
    const { rows } = await clients.su.query<{ t: string }>(`SELECT tgrelid::regclass::text || '.' || tgname AS t FROM pg_trigger
      WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM pg_class WHERE relnamespace = 'public'::regnamespace) ORDER BY 1`);
    expect(rows.map((r) => r.t)).toEqual([...TESTED_TRIGGERS].sort());
    const disabled = await clients.su.query(`SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgenabled = 'D'`);
    expect(disabled.rows).toEqual([]);
  });

  it('audit_log: no UPDATE, DELETE or TRUNCATE for anyone (superuser: trigger; owner: no policy; runtime: no privilege)', async () => {
    expect(await codeOf('su', `UPDATE audit_log SET action = 'x'`)).toBe('23001');
    expect(await codeOf('su', 'DELETE FROM audit_log')).toBe('23001');
    // The owner (FORCEd RLS, SYSTEM) has no UPDATE / DELETE policy: the statements match no row; the trigger stays behind it.
    expect(await rowCount('migrator', `UPDATE audit_log SET action = 'x'`)).toBe(0);
    expect(await rowCount('migrator', 'DELETE FROM audit_log')).toBe(0);
    for (const sql of [`UPDATE audit_log SET action = 'x'`, 'DELETE FROM audit_log', 'TRUNCATE audit_log']) {
      expect(await codeOf('app', sql), sql).toBe('42501');
    }
    // INSERT stays possible, as yourself only.
    expect(await codeOf('app', `INSERT INTO audit_log (actor_id, action, entity_type) VALUES ('${ID.user}', 'ok', 't')`)).toBeNull();
    expect(await codeOf('app', `INSERT INTO audit_log (actor_id, action, entity_type) VALUES ('${ID.author}', 'spoof', 't')`)).toBe('42501');
  });

  it('month snapshots, their rows, written reports and submittal changes: no UPDATE for anyone; DELETE only by the owner (the purge functions)', async () => {
    for (const table of ['month_snapshots', 'month_snapshot_rows', 'month_report_versions', 'submittal_changes']) {
      expect(await codeOf('su', `UPDATE ${table} SET id = id`), table).toBe('23001');
      // The written reports have no UPDATE policy: the owner sees no row to change, before the trigger is asked.
      if (table === 'month_report_versions') expect(await rowCount('migrator', `UPDATE ${table} SET id = id`)).toBe(0);
      else expect(await codeOf('migrator', `UPDATE ${table} SET id = id`), table).toBe('23001');
      expect(await codeOf('su', `DELETE FROM ${table}`), table).toBe('23001');
      expect(await codeOf('app', `UPDATE ${table} SET id = id`), table).toBe('42501');
      expect(await codeOf('app', `DELETE FROM ${table}`), table).toBe('42501');
    }
    // The owner is exempt by design (it runs app_purge_project_snapshots): a migrator login can delete directly.
    expect(await rowCount('migrator', 'DELETE FROM month_snapshot_rows')).toBe(1);
  });

  it('corrections: status changes are allowed, deletes are not (except the owner, as for snapshots)', async () => {
    expect(await rowCount('app', `UPDATE corrections SET status = 'WITHDRAWN'`)).toBe(1);
    expect(await codeOf('app', 'DELETE FROM corrections')).toBe('42501');
    expect(await codeOf('su', 'DELETE FROM corrections')).toBe('23001');
    expect(await rowCount('migrator', 'DELETE FROM corrections')).toBe(1);
  });

  it('search text triggers keep the trigram columns of submittal rows and lessons in step', async () => {
    await inTx('su', async (c) => {
      await c.query(`UPDATE submittal_rows SET title = 'Chiller plant', subcontractor = 'Acme MEP' WHERE id = $1`, [ID.row]);
      const text = (await c.query(`SELECT search_text FROM submittal_rows WHERE id = $1`, [ID.row])).rows[0].search_text as string;
      expect(text).toContain('Chiller plant');
      expect(text).toContain('Acme MEP');
      await c.query(`UPDATE lessons SET recommendation = 'Order cranes early'`);
      expect((await c.query(`SELECT search_text FROM lessons`)).rows[0].search_text).toContain('Order cranes early');
    });
  });

  it('project_images_version: a new photo (keys) bumps the version; nothing else does, whatever the caller writes', async () => {
    await inTx('su', async (c) => {
      const version = async () => (await c.query(`SELECT version FROM project_images`)).rows[0].version as number;
      const before = await version();
      await c.query(`UPDATE project_images SET focal_x = 0.2, version = 99`);
      expect(await version()).toBe(before);
      await c.query(`UPDATE project_images SET banner_key = 'n/b.webp', thumbnail_key = 'n/t.webp', version = 1`);
      expect(await version()).toBe(before + 1);
    });
  });

  it('guard triggers: a member cannot change project status / code, nor a user their own role, e-mail or status', async () => {
    for (const sql of [`UPDATE projects SET status = 'ARCHIVED'`, `UPDATE projects SET code = 'i999'`, `UPDATE projects SET rejection_target = 0.5`, `UPDATE projects SET excel_age_warning_days = 30`]) {
      expect(await codeOf('app', sql), sql).toBe('42501');
    }
    expect(await rowCount('app', `UPDATE projects SET name = 'Header from the file'`)).toBe(1);
    const own = `WHERE id = '${ID.user}'`;
    for (const sql of [`UPDATE users SET role = 'ADMIN' ${own}`, `UPDATE users SET email = 'x@innovogroup.com' ${own}`, `UPDATE users SET status = 'DISABLED' ${own}`]) {
      expect(await codeOf('app', sql), sql).toBe('42501');
    }
    expect(await rowCount('app', `UPDATE users SET name = 'My name' ${own}`)).toBe(1);
  });

  it('principals copy: follows role changes, deletes and TRUNCATE of users', async () => {
    await inTx('su', async (c) => {
      const principal = async () => (await c.query(`SELECT role::text, active FROM app_private.principals WHERE user_id = $1`, [ID.author])).rows[0] as unknown;
      await c.query(`UPDATE users SET role = 'VIEWER', status = 'DISABLED' WHERE id = $1`, [ID.author]);
      expect(await principal()).toEqual({ role: 'VIEWER', active: false });
      await c.query('DELETE FROM lessons');
      await c.query('DELETE FROM users WHERE id = $1', [ID.author]);
      expect(await principal()).toBeUndefined();
      await c.query('TRUNCATE users CASCADE');
      expect((await c.query('SELECT count(*)::int AS n FROM app_private.principals')).rows[0].n).toBe(0);
    });
  });

  it('subcontractor merges stay one step deep: no chain, no cycle; a second name into the same firm is fine (ADR-0015 A2)', async () => {
    const merge = (from: string, to: string) =>
      `INSERT INTO subcontractor_aliases (from_key, from_name, to_key, to_name, reason, created_by) VALUES ('${from}', 'f', '${to}', 't', 'r', '${ID.user}')`;
    for (const sql of [merge('gulfsteel', 'gulfstl'), merge('gulfsteel', 'beta'), merge('beta', 'gulfstl')]) expect(await codeOf('su', sql), sql).toBe('23514');
    expect(await codeOf('su', merge('gsteel', 'gulfsteel'))).toBeNull();
  });

  it('discipline codes and variants never collide within a reference set; a variant stays in its own set', async () => {
    const variant = (set: string, code: string) =>
      `INSERT INTO discipline_variants (reference_set_id, discipline_id, code) VALUES ('${set}', '${ID.discipline}', '${code}')`;
    expect(await codeOf('su', `INSERT INTO disciplines (reference_set_id, code, name) VALUES ('${ID.setTemplate}', ' structural ', 'Dup')`)).toBe('23505');
    expect(await codeOf('su', variant(ID.setTemplate, 'str'))).toBe('23505');
    expect(await codeOf('su', variant(ID.setProject, 'Structures'))).toBe('23503');
    await inTx('su', async (c) => {
      await c.query(variant(ID.setTemplate, '  Struct   Eng '));
      expect((await c.query(`SELECT code_key FROM discipline_variants WHERE code = '  Struct   Eng '`)).rows[0].code_key).toBe('STRUCT ENG');
    });
  });
});
