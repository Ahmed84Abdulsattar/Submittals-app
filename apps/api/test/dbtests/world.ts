import pg from 'pg';

/**
 * One row in EVERY table of the schema (database testing, D63), inserted as the owner with fixed ids, so the
 * catalog-driven tests can try to break every foreign key, unique index, CHECK and trigger against real rows.
 * Plain SQL on purpose: the tests check the database itself, not the app.
 */
export const ID = {
  user: '00000000-0000-4000-8000-000000000001',
  author: '00000000-0000-4000-8000-000000000002',
  template: '00000000-0000-4000-8000-000000000010',
  setTemplate: '00000000-0000-4000-8000-000000000011',
  setProject: '00000000-0000-4000-8000-000000000012',
  discipline: '00000000-0000-4000-8000-000000000013',
  group: '00000000-0000-4000-8000-000000000014',
  category: '00000000-0000-4000-8000-000000000015',
  profile: '00000000-0000-4000-8000-000000000016',
  project: '00000000-0000-4000-8000-000000000020',
  file: '00000000-0000-4000-8000-000000000021',
  run: '00000000-0000-4000-8000-000000000022',
  row: '00000000-0000-4000-8000-000000000023',
  snapshot: '00000000-0000-4000-8000-000000000024',
} as const;

const WORLD_SQL = `
INSERT INTO users (id, email, name, role, password_hash) VALUES
  ('${ID.user}', 'tm@innovogroup.com', 'TM', 'TECHNICAL_MANAGER', 'x'),
  ('${ID.author}', 'eng@innovogroup.com', 'Eng', 'ENGINEER', 'x');
INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ('${ID.user}', 'tok-1', now() + interval '1 day');
INSERT INTO login_attempts (email, user_id, succeeded) VALUES ('tm@innovogroup.com', '${ID.user}', true);
INSERT INTO template_versions (id, code, name) VALUES ('${ID.template}', 'unified-v1', 'Unified v1');
INSERT INTO projects (id, code, name, status, template_version_id)
  VALUES ('${ID.project}', 'i901', 'World Tower', 'ACTIVE', '${ID.template}');
INSERT INTO reference_sets (id, template_version_id, scope_key, project_id) VALUES
  ('${ID.setTemplate}', '${ID.template}', 'TEMPLATE', NULL),
  ('${ID.setProject}', '${ID.template}', '${ID.project}', '${ID.project}');
INSERT INTO disciplines (id, reference_set_id, code, name) VALUES ('${ID.discipline}', '${ID.setTemplate}', 'STR', 'Structure');
INSERT INTO disciplines (reference_set_id, code, name, is_fallback) VALUES ('${ID.setTemplate}', 'GEN', 'General', true);
INSERT INTO discipline_variants (reference_set_id, discipline_id, code) VALUES ('${ID.setTemplate}', '${ID.discipline}', 'Structural');
INSERT INTO category_groups (id, reference_set_id, code, name) VALUES ('${ID.group}', '${ID.setTemplate}', 'S', '1. Structure');
INSERT INTO categories (id, reference_set_id, seq_code, name, group_id, default_discipline_id)
  VALUES ('${ID.category}', '${ID.setTemplate}', '1.04', '1.04 Concrete Works', '${ID.group}', '${ID.discipline}');
INSERT INTO material_items (reference_set_id, name, category_id) VALUES ('${ID.setTemplate}', 'Ready mix concrete', '${ID.category}');
INSERT INTO status_codes (reference_set_id, code, description, category) VALUES
  ('${ID.setTemplate}', 'A', 'Approved', 'APPROVED'), ('${ID.setTemplate}', 'C', 'Revise', 'REJECTED');
INSERT INTO mapping_profiles (id, code, kind, name, template_version_id) VALUES ('${ID.profile}', 'unified-ms-v1', 'UNIFIED', 'MS v1', '${ID.template}');
INSERT INTO project_images (project_id, uploaded_by, banner_key, thumbnail_key, banner_width, banner_height, banner_bytes,
  thumbnail_width, thumbnail_height, thumbnail_bytes)
  VALUES ('${ID.project}', '${ID.user}', 'p/banner.webp', 'p/thumb.webp', 1920, 640, 180000, 160, 160, 6000);
INSERT INTO project_members (project_id, user_id) VALUES ('${ID.project}', '${ID.user}');
INSERT INTO location_values (project_id, line, value) VALUES ('${ID.project}', 1, 'P01');
INSERT INTO source_files (id, project_id, log_type, origin, path, file_name, last_modified_at, status, profile_id, sharepoint_item_id)
  VALUES ('${ID.file}', '${ID.project}', 'MS', 'SHAREPOINT', '/ms.xlsx', 'ms.xlsx', now(), 'ACTIVE', '${ID.profile}', 'sp-item-1');
INSERT INTO source_files (project_id, log_type, origin, path, file_name, last_modified_at, status, replaces_file_id)
  VALUES ('${ID.project}', 'MS', 'UPLOAD', '/old.xlsx', 'old.xlsx', now(), 'SUPERSEDED', '${ID.file}');
INSERT INTO sync_runs (id, file_id, project_id, log_type, trigger, status)
  VALUES ('${ID.run}', '${ID.file}', '${ID.project}', 'MS', 'UPLOAD', 'SUCCEEDED');
INSERT INTO sync_holds (sync_run_id, code, message) VALUES ('${ID.run}', 'LEGACY_SWITCH', 'hold');
INSERT INTO row_warnings (sync_run_id, file_id, project_id, log_type, row_number, code, message)
  VALUES ('${ID.run}', '${ID.file}', '${ID.project}', 'MS', 9, 'DATE_ORDER', 'returned before submitted');
INSERT INTO review_rows (file_id, sync_run_id, project_id, log_type, row_number, ref, payload, payload_hash)
  VALUES ('${ID.file}', '${ID.run}', '${ID.project}', 'MS', 10, 'MS-9', '{}', 'h');
INSERT INTO skipped_rows (sync_run_id, file_id, row_number, reason) VALUES ('${ID.run}', '${ID.file}', 11, 'empty ref');
INSERT INTO submittal_rows (id, project_id, log_type, source_file_id, sheet, row_number, row_key, submittal_ref, rev, status, title)
  VALUES ('${ID.row}', '${ID.project}', 'MS', '${ID.file}', 'MS Log', 8, 'MS|UNIFIED|MS-1|0', 'MS-1', 0, 'A', 'Concrete');
SELECT refresh_kpi_views();
INSERT INTO register_rows (id, project_id, log_type, removed, retired, revision_state, status, status_sort, submittal_ref_sort,
  ref_key, rev, discipline_key, category_key, group_key, subcontractor_keys, overdue_days, late_vs_plan, rejected_twice,
  look_ahead, search_values, content_hash)
  VALUES ('${ID.row}', '${ID.project}', 'MS', false, false, 'L', 'A', 'a', 'ms-1', 'MS-1', 0, '', '', '', '{}', 0, false, false,
  '{}', '{ms-1,concrete}', 'h');
INSERT INTO register_logs (project_id, log_type, log_version, settings_hash, business_day, rules_revision, filter_values, row_count)
  SELECT project_id, log_type, version, 's', '2026-10-19', 1, '{}', 1 FROM log_versions WHERE project_id = '${ID.project}';
INSERT INTO corrections (project_id, submittal_id, field, corrected_value, reason, created_by)
  VALUES ('${ID.project}', '${ID.row}', 'subcontractor', '"Gamma"', 'typo', '${ID.user}');
INSERT INTO comments (project_id, submittal_id, author_id, body) VALUES ('${ID.project}', '${ID.row}', '${ID.user}', 'hello');
INSERT INTO attachments (project_id, submittal_id, file_name, content_type, size_bytes, storage_key, uploaded_by)
  VALUES ('${ID.project}', '${ID.row}', 'a.pdf', 'application/pdf', 1000, 'k/a.pdf', '${ID.user}');
INSERT INTO issues (project_id, type, title) VALUES ('${ID.project}', 'CONCERN', 'Crane access');
INSERT INTO issue_submittals (issue_id, project_id, log_type, submittal_ref) SELECT id, '${ID.project}', 'MS', 'MS-1' FROM issues;
INSERT INTO month_snapshots (id, project_id, log_type, month, version, trigger, closed_by, report_date, rejection_target,
  review_days_rev0, review_days_resubmission, kpis, monthly_progress)
  VALUES ('${ID.snapshot}', '${ID.project}', 'MS', '2026-09', 1, 'CLOSE', '${ID.user}', '2026-09-30', 0.1, 14, 14, '{}', '[]');
INSERT INTO month_snapshot_rows (snapshot_id, submittal_id, seq, submittal_ref, rev, status, data)
  VALUES ('${ID.snapshot}', '${ID.row}', 1, 'MS-1', 0, 'A', '{}');
INSERT INTO submittal_changes (project_id, submittal_id, field, old_value, new_value, file_name, sync_run_id, changed_at)
  VALUES ('${ID.project}', '${ID.row}', 'consultantCode', NULL, '"A"', 'ms.xlsx', '${ID.run}', now());
INSERT INTO month_reports (project_id, month, auto_freeze_on) VALUES ('${ID.project}', '2026-10', '2026-11-05');
INSERT INTO month_report_versions (project_id, month, version, trigger, technical_issues, actions_taken, impact_notes, issues, checklist, frozen_by)
  VALUES ('${ID.project}', '2026-09', 1, 'CLOSE', '', '', '', '[]', '[]', '${ID.user}');
INSERT INTO integration_state (key, value) VALUES ('sharepoint.delta', 'token');
INSERT INTO audit_log (project_id, actor_id, action, entity_type) VALUES ('${ID.project}', '${ID.user}', 'world.created', 'project');
INSERT INTO lessons (project_id, author_id, title, date, description, recommendation, status, reviewed_by, reviewed_at,
  change_title, change_date, change_description, change_recommendation, change_status, change_by, change_at)
  VALUES ('${ID.project}', '${ID.author}', 'Crane lead time', '2026-10-01', 'Late', 'Plan earlier', 'APPROVED', '${ID.user}', now(),
  'Crane lead time', '2026-10-01', 'Late', 'Plan much earlier', 'IN_REVIEW', '${ID.user}', now());
INSERT INTO subcontractor_aliases (from_key, from_name, to_key, to_name, reason, created_by)
  VALUES ('gulfstl', 'Gulf Stl', 'gulfsteel', 'Gulf Steel', 'Same firm', '${ID.user}');
`;

/** Inserts the world in one transaction (owner / superuser connection: RLS does not apply). */
export async function insertWorld(ownerUrl: string): Promise<void> {
  await withClient(ownerUrl, async (client) => {
    await client.query('BEGIN');
    await client.query(WORLD_SQL);
    await client.query('COMMIT');
  });
}

export async function withClient<T>(url: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** The SQLSTATE and constraint of a statement run in a savepoint (rolled back either way); null when it succeeded. */
export async function failureOf(client: pg.Client, sql: string): Promise<{ code: string; constraint: string | null; message: string } | null> {
  await client.query('SAVEPOINT probe');
  try {
    await client.query(sql);
    return null;
  } catch (error) {
    const e = error as { code?: string; constraint?: string; message?: string };
    return { code: e.code ?? '?', constraint: e.constraint ?? null, message: e.message ?? '' };
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT probe');
  }
}
