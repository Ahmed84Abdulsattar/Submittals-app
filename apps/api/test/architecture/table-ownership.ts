/**
 * Table ownership (ADR-0032): every table, view and SQL function of the database has ONE owner module. Only the owner
 * reads or writes it, except the accesses listed in CROSS_MODULE_ACCESS below, each with its reason.
 * `table-ownership.test.ts` scans every module's `infrastructure/` folder (Prisma delegates, raw SQL) and the query
 * functions of `src/database/queries` each module calls, and fails on any other access.
 *
 * Adding a table: give it an owner here in the same pull request as the migration.
 * Reading another module's table: prefer its index.ts; if a direct read is really needed, add an entry with the reason
 * and have the architect approve it. Removing a cross-module read: delete its entry (a stale entry fails the test).
 */

export type ModuleName =
  | 'identity'
  | 'projects'
  | 'subcontractors'
  | 'files'
  | 'submittals'
  | 'issues'
  | 'lessons'
  | 'integrations/sharepoint'
  | 'importing'
  | 'reporting'
  | 'project-admin';

/**
 * `platform`: a table no module owns. It is written only through a port of `src/platform` whose one adapter lives in
 * `src/database` (see PLATFORM_WRITERS); a module that names it needs an entry in CROSS_MODULE_ACCESS like any other.
 */
export type Owner = ModuleName | 'platform';

/** Owner of every table (schema.prisma `@@map`), view and SQL function the application code names. */
export const TABLE_OWNERS: Readonly<Record<string, Owner>> = {
  // platform: the append-only audit trail (ADR-0010 A1), written through the AUDIT_TRAIL port (ADR-0014 A5)
  audit_log: 'platform',
  // identity: accounts, sessions and who may see which project
  users: 'identity',
  sessions: 'identity',
  login_attempts: 'identity',
  project_members: 'identity',
  app_session_by_token_hash: 'identity',
  // projects: the project and its per-project code lists (project-specific values are data, docs/02-architecture.md)
  projects: 'projects',
  project_images: 'projects',
  location_values: 'projects',
  template_versions: 'projects',
  reference_sets: 'projects',
  disciplines: 'projects',
  discipline_variants: 'projects',
  category_groups: 'projects',
  categories: 'projects',
  material_items: 'projects',
  status_codes: 'projects',
  // subcontractors
  subcontractor_aliases: 'subcontractors',
  // files: app-only attachments
  attachments: 'files',
  // submittals: the rows, corrections, comments, history and the read models written with them (ADR-0020, 0029, 0030)
  submittal_rows: 'submittals',
  corrections: 'submittals',
  comments: 'submittals',
  submittal_changes: 'submittals',
  log_versions: 'submittals',
  register_rows: 'submittals',
  register_logs: 'submittals',
  kpi_latest_counts: 'submittals',
  v_kpi_latest: 'submittals',
  refresh_log_kpis: 'submittals',
  app_purge_file_corrections: 'submittals',
  app_purge_project_corrections: 'submittals',
  // issues and lessons (company-wide, ADR-0017)
  issues: 'issues',
  issue_submittals: 'issues',
  lessons: 'lessons',
  // integrations/sharepoint: delta links and the delegated refresh token
  integration_state: 'integrations/sharepoint',
  // importing: source files, sync runs and their details, mapping profiles, the notes about kept upload copies
  upload_notes: 'importing',
  source_files: 'importing',
  sync_runs: 'importing',
  sync_holds: 'importing',
  row_warnings: 'importing',
  review_rows: 'importing',
  skipped_rows: 'importing',
  mapping_profiles: 'importing',
  // reporting: frozen month-end snapshots and the written month-end report (ADR-0010)
  month_snapshots: 'reporting',
  month_snapshot_rows: 'reporting',
  month_reports: 'reporting',
  month_report_versions: 'reporting',
  app_purge_project_snapshots: 'reporting',
};

/**
 * The only files outside `src/modules` that may name a platform table: the adapter of the port, and the seed CLI that
 * creates or resets the first administrator outside the running app (paths relative to apps/api).
 */
export const PLATFORM_WRITERS: Readonly<Record<string, readonly string[]>> = {
  audit_log: [
    'src/database/prisma-persistence.ts',
    'src/database/seed/admin-create.ts',
    'src/database/seed/admin-reset.ts',
  ],
};

export interface CrossModuleAccess {
  readonly module: ModuleName;
  readonly table: string;
  readonly access: 'read' | 'write';
  readonly reason: string;
}

/** Today's accesses to another module's tables (ADR-0032 §3). `write` includes the read of the same table. */
export const CROSS_MODULE_ACCESS: readonly CrossModuleAccess[] = [
  { module: 'files', table: 'submittal_rows', access: 'read', reason: 'checks that a submittal belongs to the project before listing or adding its attachments' },
  { module: 'files', table: 'users', access: 'read', reason: 'names of the people who uploaded attachments' },
  { module: 'identity', table: 'projects', access: 'read', reason: 'codes and names of the projects a user is a member of (user admin screen, memberships)' },
  { module: 'importing', table: 'users', access: 'read', reason: 'names of the people who ran a sync or decided a review row' },
  { module: 'importing', table: 'submittal_rows', access: 'read', reason: 'file retention: a replaced file that rows still point at is never pruned (database.md §3.18)' },
  { module: 'integrations/sharepoint', table: 'upload_notes', access: 'write', reason: 'the manual upload store notes every copy before its bytes are stored, outside the import transaction, so the nightly sweep of importing finds a copy nothing refers to; ends when the manual upload store moves to importing' },
  { module: 'issues', table: 'projects', access: 'read', reason: 'counts the linked projects the user may see (row-level security filters the count)' },
  { module: 'projects', table: 'project_members', access: 'write', reason: 'project delete (D34) removes the memberships of the project in the purge transaction' },
  { module: 'projects', table: 'source_files', access: 'read', reason: 'project list and project files: which log types a project has (ACTIVE files)' },
  { module: 'projects', table: 'sync_runs', access: 'read', reason: 'project list: sync state and the date of the last old-format import' },
  { module: 'projects', table: 'v_kpi_latest', access: 'read', reason: 'project list: counts of latest rows per log (written by submittals with every sync, ADR-0030)' },
  { module: 'projects', table: 'subcontractor_aliases', access: 'read', reason: 'the names an admin merged go into the rule settings, so a merge applies everywhere (ADR-0015 A2)' },
  { module: 'submittals', table: 'source_files', access: 'read', reason: 'the file a row came from: last-saved time for Overdue Days and the history of a submittal (ADR-0024)' },
  { module: 'submittals', table: 'users', access: 'read', reason: 'names of the people who corrected or commented' },
  { module: 'submittals', table: 'attachments', access: 'write', reason: 'file and project purge (D32, D34): counts and deletes the attachment rows of the rows it purges, in the same transaction' },
  { module: 'importing', table: 'audit_log', access: 'write', reason: 'the nightly file-history prune writes its source-file.pruned entry in its own locked transaction; to move onto the AUDIT_TRAIL port' },
];
