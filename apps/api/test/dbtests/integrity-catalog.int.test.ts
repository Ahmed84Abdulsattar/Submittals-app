import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { failureOf, ID, insertWorld } from './world';
import { CHECK_PROBES, UNIQUE_PROBES, UNREACHABLE_CHECKS } from './integrity-probes';

/**
 * "Database testing / data integrity" (D63): EVERY foreign key, CHECK constraint and unique index of the
 * migrated schema is read from the catalog and attacked against real rows (world.ts: one row in every table). A new
 * constraint without a probe fails the completeness assertions, so this file grows with the schema.
 * Every probe runs in a savepoint of one owner (superuser) transaction that is rolled back at the end.
 */
const ZERO = '00000000-0000-0000-0000-000000000000';
/** Tables whose rows cannot be UPDATEd (append-only triggers): their foreign keys are attacked with an INSERT copy. */
const APPEND_ONLY = new Set(['audit_log', 'month_snapshots', 'month_snapshot_rows', 'month_report_versions', 'submittal_changes']);
/** Columns that a CHECK ties to the foreign key and must move with it (reference_sets: scope_key = project_id). */
const WITH_FK: Readonly<Record<string, string>> = { reference_sets_project_id_fkey: `, scope_key = '${ZERO}'` };

interface ForeignKey {
  readonly child: string;
  readonly name: string;
  readonly column: string;
  readonly parent: string;
  readonly onDelete: string;
}

/** ON DELETE of every foreign key as declared in schema.prisma (r = restrict / no action, c = cascade, n = set null). */
const EXPECTED_ON_DELETE: Readonly<Record<string, string>> = {
  sessions_user_id_fkey: 'c', login_attempts_user_id_fkey: 'n', reference_sets_project_id_fkey: 'c',
  reference_sets_template_version_id_fkey: 'r', disciplines_reference_set_id_fkey: 'c',
  category_groups_reference_set_id_fkey: 'c', categories_default_discipline_id_fkey: 'n', categories_group_id_fkey: 'r',
  categories_reference_set_id_fkey: 'c', material_items_category_id_fkey: 'r', material_items_reference_set_id_fkey: 'c',
  status_codes_reference_set_id_fkey: 'c', mapping_profiles_template_version_id_fkey: 'r',
  projects_template_version_id_fkey: 'r', project_members_project_id_fkey: 'c', project_members_user_id_fkey: 'c',
  location_values_project_id_fkey: 'c', source_files_profile_id_fkey: 'r', source_files_project_id_fkey: 'r',
  source_files_replaces_file_id_fkey: 'n', sync_runs_file_id_fkey: 'r', sync_runs_project_id_fkey: 'r',
  sync_holds_sync_run_id_fkey: 'c', row_warnings_sync_run_id_fkey: 'c', skipped_rows_sync_run_id_fkey: 'c',
  submittal_rows_project_id_fkey: 'r', submittal_rows_source_file_id_fkey: 'r', corrections_project_id_fkey: 'r',
  corrections_submittal_id_fkey: 'r', comments_project_id_fkey: 'r', comments_submittal_id_fkey: 'r',
  attachments_project_id_fkey: 'r', attachments_submittal_id_fkey: 'r', issues_project_id_fkey: 'n',
  month_snapshots_project_id_fkey: 'r', month_snapshot_rows_snapshot_id_fkey: 'r', lessons_author_id_fkey: 'r',
  lessons_project_id_fkey: 'n', review_rows_file_id_fkey: 'c', review_rows_project_id_fkey: 'r',
  review_rows_sync_run_id_fkey: 'c', project_images_project_id_fkey: 'c', project_images_uploaded_by_fkey: 'r',
  discipline_variants_discipline_id_fkey: 'c', discipline_variants_reference_set_id_fkey: 'c',
  lessons_reviewed_by_fkey: 'n', lessons_change_by_fkey: 'r',
  month_reports_project_id_fkey: 'c', month_report_versions_project_id_fkey: 'r',
  submittal_changes_project_id_fkey: 'r', submittal_changes_submittal_id_fkey: 'r',
  subcontractor_aliases_created_by_fkey: 'r',
  issue_submittals_issue_id_fkey: 'c', issue_submittals_project_id_fkey: 'c',
  log_versions_project_id_fkey: 'c', kpi_latest_counts_project_id_fkey: 'c',
  register_rows_id_fkey: 'c', register_rows_project_id_fkey: 'c', register_logs_project_id_fkey: 'c',
};

describe('data integrity: every foreign key, CHECK and unique index (catalog-driven, D63)', () => {
  let db: TestDatabase;
  let owner: pg.Client;

  beforeAll(async () => {
    db = await startTestDatabase();
    await insertWorld(db.ownerUrl);
    owner = new pg.Client({ connectionString: db.ownerUrl });
    await owner.connect();
    await owner.query('BEGIN');
  }, 180_000);
  afterAll(async () => {
    await owner?.query('ROLLBACK');
    await owner?.end();
    await db?.stop();
  });

  const foreignKeys = async (): Promise<ForeignKey[]> =>
    (await owner.query<ForeignKey>(`
      SELECT c.conrelid::regclass::text AS child, c.conname AS name, a.attname AS column,
             c.confrelid::regclass::text AS parent, c.confdeltype AS "onDelete"
      FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace ORDER BY 1, 2`)).rows;

  it('every table has a row to attack (the world fixture is complete)', async () => {
    const { rows } = await owner.query<{ table: string; n: number }>(`
      SELECT c.relname AS table, (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I', c.relname), false, true, '')))[1]::text::int AS n
      FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname NOT LIKE '\\_prisma%'`);
    expect(rows.length).toBe(42);
    expect(rows.filter((r) => r.n === 0).map((r) => r.table)).toEqual([]);
  });

  it('every foreign key refuses a parent that does not exist, and is validated (not NOT VALID)', async () => {
    const fks = await foreignKeys();
    expect(fks).toHaveLength(Object.keys(EXPECTED_ON_DELETE).length);
    const unvalidated = await owner.query(`SELECT conname FROM pg_constraint WHERE contype = 'f' AND NOT convalidated`);
    expect(unvalidated.rows).toEqual([]);
    const misses: string[] = [];
    for (const fk of fks) {
      const sql = APPEND_ONLY.has(fk.child)
        ? `INSERT INTO ${fk.child} SELECT (jsonb_populate_record(NULL::${fk.child}, to_jsonb(x)
             || jsonb_build_object('id', gen_random_uuid(), '${fk.column}', '${ZERO}'))).* FROM ${fk.child} x LIMIT 1`
        : `UPDATE ${fk.child} SET ${fk.column} = '${ZERO}'${WITH_FK[fk.name] ?? ''}
             WHERE ctid = (SELECT ctid FROM ${fk.child} WHERE ${fk.column} IS NOT NULL LIMIT 1)`;
      const failure = await failureOf(owner, sql);
      // discipline_variants: its BEFORE trigger checks the parent first and raises the same SQLSTATE.
      const ok = failure?.code === '23503' && (failure.constraint === fk.name || fk.child === 'discipline_variants');
      if (!ok) misses.push(`${fk.name}: ${JSON.stringify(failure)}`);
    }
    expect(misses).toEqual([]);
  });

  it('every foreign key deletes as declared in schema.prisma; RESTRICT parents cannot be deleted while referenced', async () => {
    const fks = await foreignKeys();
    expect(Object.fromEntries(fks.map((fk) => [fk.name, fk.onDelete === 'a' ? 'r' : fk.onDelete]))).toEqual(EXPECTED_ON_DELETE);
    const deletable: string[] = [];
    for (const fk of fks.filter((f) => f.onDelete === 'r' || f.onDelete === 'a')) {
      const failure = await failureOf(owner, `DELETE FROM ${fk.parent} WHERE id IN (SELECT ${fk.column} FROM ${fk.child} WHERE ${fk.column} IS NOT NULL)`);
      // 23503 = a foreign key refused it; 23001 = the parent is append-only (month_snapshots) and refused it first.
      if (failure === null || !['23503', '23001'].includes(failure.code)) deletable.push(`${fk.name}: ${JSON.stringify(failure)}`);
    }
    expect(deletable).toEqual([]);
  });

  it('CASCADE and SET NULL behave: a user and a project without restricting children go with their dependants; an index row with its row', async () => {
    await owner.query('SAVEPOINT cascade');
    try {
      await expectCascadeAndSetNull();
    } finally {
      await owner.query('ROLLBACK TO SAVEPOINT cascade');
    }
  });

  async function expectCascadeAndSetNull(): Promise<void> {
    const user = (await owner.query(`INSERT INTO users (email, name, role, password_hash) VALUES ('gone@innovogroup.com', 'G', 'VIEWER', 'x') RETURNING id`)).rows[0].id as string;
    await owner.query(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, 'gone', now())`, [user]);
    await owner.query(`INSERT INTO project_members (project_id, user_id) VALUES ($1, $2)`, [ID.project, user]);
    await owner.query(`INSERT INTO login_attempts (email, user_id, succeeded) VALUES ('gone@innovogroup.com', $1, false)`, [user]);
    await owner.query('DELETE FROM users WHERE id = $1', [user]);
    const left = await owner.query(`SELECT (SELECT count(*) FROM sessions WHERE token_hash = 'gone')::int AS s,
      (SELECT count(*) FROM project_members WHERE user_id = $1)::int AS m,
      (SELECT count(*) FROM login_attempts WHERE email = 'gone@innovogroup.com' AND user_id IS NULL)::int AS a`, [user]);
    expect(left.rows[0]).toEqual({ s: 0, m: 0, a: 1 });

    const project = (await owner.query(`INSERT INTO projects (code, name) VALUES ('i902', 'Bare') RETURNING id`)).rows[0].id as string;
    await owner.query(`INSERT INTO reference_sets (template_version_id, scope_key, project_id) VALUES ($1, $2::text, $2::uuid)`, [ID.template, project]);
    await owner.query(`INSERT INTO location_values (project_id, line, value) VALUES ($1, 2, 'L2')`, [project]);
    await owner.query(`INSERT INTO issues (project_id, type, title) VALUES ($1, 'IMPACT', 'kept')`, [project]);
    await owner.query(`INSERT INTO lessons (project_id, author_id, title, date, description, recommendation) VALUES ($1, $2, 'kept', '2026-10-01', 'd', 'r')`, [project, ID.author]);
    await owner.query(`INSERT INTO register_logs (project_id, log_type, log_version, settings_hash, business_day, rules_revision,
      filter_values, row_count) VALUES ($1, 'SD', 0, 's', '2026-10-19', 1, '{}', 0)`, [project]);
    await owner.query('DELETE FROM projects WHERE id = $1', [project]);
    const after = await owner.query(`SELECT (SELECT count(*) FROM reference_sets WHERE scope_key = $1)::int AS sets,
      (SELECT count(*) FROM location_values WHERE project_id = $1::uuid)::int AS locations,
      (SELECT count(*) FROM issues WHERE title = 'kept' AND project_id IS NULL)::int AS issues,
      (SELECT count(*) FROM lessons WHERE title = 'kept' AND project_id IS NULL)::int AS lessons,
      (SELECT count(*) FROM register_logs WHERE project_id = $1::uuid)::int AS stamps`, [project]);
    expect(after.rows[0]).toEqual({ sets: 0, locations: 0, issues: 1, lessons: 1, stamps: 0 });
    await indexRowGoesWithItsRow();
  }

  /** ADR-0029: a submittal row deleted (a purge) takes its register index row with it. */
  async function indexRowGoesWithItsRow(): Promise<void> {
    const row = (await owner.query(`INSERT INTO submittal_rows (project_id, log_type, source_file_id, sheet, row_number, row_key,
      submittal_ref, rev) VALUES ($1, 'MS', $2, 'MS Log', 30, 'MS|UNIFIED|MS-30|0', 'MS-30', 0) RETURNING id`, [ID.project, ID.file])).rows[0].id as string;
    await owner.query(`INSERT INTO register_rows (id, project_id, log_type, removed, retired, revision_state, submittal_ref_sort,
      ref_key, rev, discipline_key, category_key, group_key, subcontractor_keys, overdue_days, late_vs_plan, rejected_twice,
      look_ahead, search_values, content_hash) SELECT id, project_id, log_type, false, false, 'L', 'ms-30', 'MS-30', 0, '', '', '',
      '{}', 0, false, false, '{}', '{}', 'h' FROM submittal_rows WHERE id = $1`, [row]);
    await owner.query('DELETE FROM submittal_rows WHERE id = $1', [row]);
    expect((await owner.query('SELECT count(*)::int AS n FROM register_rows WHERE id = $1', [row])).rows[0]).toEqual({ n: 0 });
  }

  it('every CHECK constraint refuses a violating row with its own name', async () => {
    const { rows } = await owner.query<{ name: string }>(
      `SELECT conname AS name FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace ORDER BY 1`);
    expect(rows.map((r) => r.name)).toEqual(Object.keys(CHECK_PROBES).sort());
    const misses: string[] = [];
    for (const [name, sql] of Object.entries(CHECK_PROBES)) {
      const failure = await failureOf(owner, sql);
      const reported = UNREACHABLE_CHECKS[name] ?? name;
      if (failure?.code !== '23514' || failure.constraint !== reported) misses.push(`${name}: ${JSON.stringify(failure)}`);
    }
    expect(misses).toEqual([]);
  });

  it('every unique index (25: 5 partial, 1 on lower(code)) refuses a duplicate with its own name', async () => {
    const { rows } = await owner.query<{ name: string }>(`
      SELECT i.indexrelid::regclass::text AS name FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid
      WHERE t.relnamespace = 'public'::regnamespace AND t.relkind = 'r' AND i.indisunique AND NOT i.indisprimary ORDER BY 1`);
    expect(rows.map((r) => r.name)).toEqual(Object.keys(UNIQUE_PROBES).sort());
    const misses: string[] = [];
    for (const [name, probe] of Object.entries(UNIQUE_PROBES)) {
      const failure = await failureOf(owner, probe.sql);
      const accepted = probe.alsoAccept ?? [];
      if (failure?.code !== '23505' || !(failure.constraint === name || accepted.includes(failure.constraint ?? '')))
        misses.push(`${name}: ${JSON.stringify(failure)}`);
    }
    expect(misses).toEqual([]);
  });

  it('only the primary key, unique indexes and CHECKs above guard data: no NOT VALID, no deferred constraints', async () => {
    const { rows } = await owner.query(`SELECT conname FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace AND (condeferrable OR NOT convalidated)`);
    expect(rows).toEqual([]);
  });
});
