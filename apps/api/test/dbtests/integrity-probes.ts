import { ID } from './world';

/**
 * One violating statement per CHECK constraint and per unique index of the schema (D63). Each runs against the rows of
 * world.ts inside a savepoint. `alsoAccept`: another constraint of the same row that PostgreSQL reports first (CHECKs are
 * evaluated in name order), documented in docs/testing/database/report.md.
 */
export interface Probe {
  readonly sql: string;
  readonly alsoAccept?: readonly string[];
}

/** An INSERT that copies one existing row with a new id and the given column values (JSON, no quotes inside). */
export const copyOf = (table: string, where: string, patch: Record<string, unknown> = {}): string =>
  `INSERT INTO ${table} SELECT (jsonb_populate_record(NULL::${table}, to_jsonb(x) || jsonb_build_object('id', gen_random_uuid())
     || '${JSON.stringify(patch)}'::jsonb)).* FROM ${table} x WHERE ${where} LIMIT 1`;

const set = (table: string, assignment: string, id: string): string => `UPDATE ${table} SET ${assignment} WHERE id = '${id}'`;
const row = (assignment: string): string => set('submittal_rows', assignment, ID.row);
const firstOf = (table: string, assignment: string): string =>
  `UPDATE ${table} SET ${assignment} WHERE ctid = (SELECT ctid FROM ${table} LIMIT 1)`;
const image = (patch: Record<string, unknown>): string =>
  copyOf('project_images', 'true', { banner_key: 'z/b.webp', thumbnail_key: 'z/t.webp', project_id: ID.project, ...patch });

export const CHECK_PROBES: Readonly<Record<string, string>> = {
  users_email_lowercase: set('users', `email = 'TM@innovogroup.com'`, ID.user),
  users_failed_login_count_nonneg: set('users', 'failed_login_count = -1', ID.user),
  reference_sets_scope_matches_project: set('reference_sets', `scope_key = 'another'`, ID.setProject),
  projects_rejection_target_range: set('projects', 'rejection_target = 1.5', ID.project),
  projects_excel_age_warning_days_range: set('projects', 'excel_age_warning_days = 0', ID.project),
  projects_review_days_positive: set('projects', 'review_days_rev0 = 0', ID.project),
  location_values_line_range: firstOf('location_values', 'line = 4'),
  register_rows_log_type_check: set('register_rows', `log_type = 'XX'`, ID.row),
  source_files_legacy_is_upload: set('source_files', `source = 'LEGACY'`, ID.file),
  source_files_dashboard_figures_unified: copyOf('source_files', `origin = 'UPLOAD'`, { source: 'LEGACY', origin: 'LEGACY_UPLOAD', dashboard_figures: {} }),
  source_files_missing_is_sharepoint: set('source_files', 'sharepoint_item_id = NULL, missing_since = now()', ID.file),
  submittal_rows_dup_seq_nonneg: row('dup_seq = -1'),
  submittal_rows_ms_has_no_location: row(`location_1 = 'P01'`),
  submittal_rows_overdue_source_matches_source: row(`overdue_source = 'CALCULATED'`),
  submittal_rows_retired_is_legacy: row('retired_at = now()'),
  submittal_rows_rev_nonneg: row('rev = -1'),
  submittal_rows_row_number_positive: row('row_number = 0'),
  corrections_identity_fields_forbidden: firstOf('corrections', `field = 'rev'`),
  corrections_reason_required: firstOf('corrections', `reason = '   '`),
  comments_body_not_empty: firstOf('comments', `body = ' '`),
  attachments_size_range: firstOf('attachments', 'size_bytes = 52428801'), // MAX_ATTACHMENT_BYTES (50 MB) + 1
  month_snapshots_month_format: copyOf('month_snapshots', 'true', { month: '2026-13' }),
  month_snapshots_reclose_needs_reason: copyOf('month_snapshots', 'true', { trigger: 'RECLOSE', version: 2 }),
  // version < 1 always breaks reclose_needs_reason too, which sorts first: the probe uses RECLOSE with a reason and
  // version 0, which only this constraint and reclose_needs_reason (version > 1) refuse -> see UNREACHABLE_CHECKS.
  month_snapshots_version_positive: copyOf('month_snapshots', 'true', { trigger: 'RECLOSE', version: 0, reason: 'r' }),
  month_snapshots_closed_by_person: copyOf('month_snapshots', 'true', { closed_by: null }),
  month_reports_month_format: firstOf('month_reports', `month = '2026-00'`),
  month_report_versions_month_format: copyOf('month_report_versions', 'true', { month: '2026-13' }),
  month_report_versions_version_positive: copyOf('month_report_versions', 'true', { version: 0 }),
  month_report_versions_reclose_needs_reason: copyOf('month_report_versions', 'true', { trigger: 'RECLOSE', version: 2 }),
  month_report_versions_frozen_by_person: copyOf('month_report_versions', 'true', { frozen_by: null }),
  lessons_description_length: firstOf('lessons', `description = repeat('x', 4001)`),
  lessons_recommendation_length: firstOf('lessons', `recommendation = repeat('x', 4001)`),
  lessons_title_length: firstOf('lessons', `title = ''`),
  lessons_change_complete: firstOf('lessons', 'change_title = NULL'),
  lessons_change_note_when_returned: firstOf('lessons', `change_status = 'CHANGES_REQUESTED', change_note = NULL`),
  lessons_change_text_length: firstOf('lessons', `change_description = repeat('x', 4001)`),
  lessons_change_title_length: firstOf('lessons', `change_title = ''`),
  lessons_review_note_when_returned: firstOf('lessons', `status = 'CHANGES_REQUESTED', review_note = NULL, change_status = NULL,
    change_title = NULL, change_date = NULL, change_description = NULL, change_recommendation = NULL, change_by = NULL, change_at = NULL`),
  subcontractor_aliases_two_names: firstOf('subcontractor_aliases', 'to_key = from_key'),
  subcontractor_aliases_keys_not_blank: firstOf('subcontractor_aliases', `to_key = '(none)'`),
  subcontractor_aliases_reason_length: firstOf('subcontractor_aliases', `reason = '  '`),
  project_images_banner_size: image({ banner_bytes: 5242881 }),
  project_images_thumbnail_size: image({ thumbnail_width: 0 }),
  project_images_content_type_webp: image({ content_type: 'image/png' }),
  project_images_distinct_keys: image({ thumbnail_key: 'z/b.webp' }),
  project_images_focal_point: image({ focal_x: 1.5 }),
  project_images_version_positive: image({ version: 0 }),
  discipline_variants_code_not_blank: firstOf('discipline_variants', `code = '  '`),
};

/** CHECKs that can never be the one reported, because a constraint sorting before them refuses every such row. */
export const UNREACHABLE_CHECKS: Readonly<Record<string, string>> = {
  month_snapshots_version_positive: 'month_snapshots_reclose_needs_reason',
};

const file = `id = '${ID.file}'`;

export const UNIQUE_PROBES: Readonly<Record<string, Probe>> = {
  users_email_key: { sql: copyOf('users', `id = '${ID.user}'`) },
  sessions_token_hash_key: { sql: copyOf('sessions', 'true') },
  template_versions_code_key: { sql: copyOf('template_versions', 'true') },
  reference_sets_template_version_id_scope_key_key: { sql: copyOf('reference_sets', `id = '${ID.setTemplate}'`) },
  disciplines_reference_set_id_code_key: { sql: copyOf('disciplines', `id = '${ID.discipline}'`) },
  disciplines_one_fallback_key: { sql: copyOf('disciplines', 'is_fallback', { code: 'GEN2' }) },
  category_groups_reference_set_id_name_key: { sql: copyOf('category_groups', 'true') },
  categories_reference_set_id_name_key: { sql: copyOf('categories', 'true') },
  material_items_reference_set_id_name_key: { sql: copyOf('material_items', 'true') },
  status_codes_reference_set_id_code_key: { sql: copyOf('status_codes', `code = 'A'`) },
  mapping_profiles_code_key: { sql: copyOf('mapping_profiles', 'true') },
  // The same code breaks both project indexes; which one PostgreSQL checks first is an implementation detail.
  projects_code_key: { sql: copyOf('projects', 'true'), alsoAccept: ['projects_code_lower_key'] },
  projects_code_lower_key: { sql: copyOf('projects', 'true', { code: 'I901' }) },
  project_members_project_id_user_id_key: { sql: copyOf('project_members', 'true') },
  location_values_project_id_line_value_key: { sql: copyOf('location_values', 'true') },
  source_files_one_active_unified: { sql: copyOf('source_files', file, { sharepoint_item_id: null }) },
  source_files_sharepoint_item_active_key: { sql: copyOf('source_files', file, { log_type: 'SD' }) },
  sync_runs_one_running_per_file: {
    sql: `UPDATE sync_runs SET status = 'RUNNING'; ${copyOf('sync_runs', 'true')}`,
  },
  sync_holds_sync_run_id_code_key: { sql: copyOf('sync_holds', 'true') },
  submittal_rows_project_id_row_key_key: { sql: copyOf('submittal_rows', 'true') },
  corrections_one_open_per_field: { sql: copyOf('corrections', 'true') },
  month_snapshots_project_id_log_type_month_version_key: { sql: copyOf('month_snapshots', 'true') },
  month_snapshot_rows_snapshot_id_seq_key: { sql: copyOf('month_snapshot_rows', 'true') },
  month_report_versions_project_id_month_version_key: { sql: copyOf('month_report_versions', 'true') },
  project_images_project_id_key: { sql: copyOf('project_images', 'true', { banner_key: 'q/b.webp', thumbnail_key: 'q/t.webp' }) },
  subcontractor_aliases_from_key_key: { sql: copyOf('subcontractor_aliases', 'true') },
  discipline_variants_reference_set_id_code_key_key: { sql: copyOf('discipline_variants', 'true') },
};
