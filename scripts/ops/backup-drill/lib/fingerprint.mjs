// Fingerprint of a database for the backup / DR drill: what must come back identical after a restore. Read as the
// cluster superuser (row-level security does not hide rows from it). Every part is a small JSON value or an md5, so
// source and restore are compared part by part and a difference names what was lost.
import { withClient } from './cluster.mjs';

/** Tables whose full content is checksummed (every column, ordered by primary key). */
export const KEY_TABLES = ['projects', 'users', 'project_members', 'source_files', 'sync_runs', 'submittal_rows', 'corrections',
  'comments', 'issues', 'month_snapshots', 'month_snapshot_rows', 'audit_log', 'status_codes', 'disciplines', 'categories',
  'material_items', '_prisma_migrations'];

const one = async (c, sql) => (await c.query(sql)).rows[0]?.v ?? null;

async function rowCounts(c) {
  const { rows } = await c.query(`SELECT n.nspname || '.' || t.relname AS t FROM pg_class t JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE t.relkind IN ('r', 'p', 'm') AND n.nspname IN ('public', 'pgboss', 'app_private') ORDER BY 1`);
  const counts = {};
  for (const { t } of rows) {
    const [schema, table] = t.split('.');
    counts[t] = Number(await one(c, `SELECT count(*) AS v FROM ${c.escapeIdentifier(schema)}.${c.escapeIdentifier(table)}`));
  }
  return counts;
}

async function checksums(c) {
  const sums = {};
  for (const table of KEY_TABLES) {
    const order = table === '_prisma_migrations' ? 'migration_name' : 'id';
    // _prisma_migrations: what was applied (name, checksum, finished), not the timing columns.
    const row = table === '_prisma_migrations' ? 'row(t.migration_name, t.checksum, t.finished_at IS NOT NULL, t.rolled_back_at)' : 't';
    sums[table] = await one(c, `SELECT md5(coalesce(string_agg(${row}::text, '|' ORDER BY t.${order}), '')) AS v FROM ${table} t`);
  }
  return sums;
}

/** Constraint definitions are compared without parentheses: a restore re-parses a CHECK and its deparsed text may nest
 *  AND groups differently (seen: project_images_focal_point), which is the same constraint. */
/** Definitions: policies, RLS flags, grants, functions, triggers, indexes, constraints, views, default privileges. */
const CATALOG = {
  policies: `SELECT md5(string_agg(format('%s.%s %s %s %s %s', schemaname, tablename, policyname, cmd, qual, with_check), '|'
    ORDER BY schemaname, tablename, policyname)) AS v FROM pg_policies`,
  policyCount: `SELECT count(*)::int AS v FROM pg_policies`,
  rowSecurity: `SELECT md5(string_agg(format('%s %s %s', relname, relrowsecurity, relforcerowsecurity), '|' ORDER BY relname)) AS v
    FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'`,
  forcedTables: `SELECT count(*)::int AS v FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relforcerowsecurity`,
  tableGrants: `SELECT md5(string_agg(format('%s.%s %s %s', table_schema, table_name, grantee, privilege_type), '|'
    ORDER BY table_schema, table_name, grantee, privilege_type)) AS v FROM information_schema.role_table_grants
    WHERE grantee IN ('innovo_app', 'innovo_api', 'innovo_worker', 'PUBLIC')`,
  tableGrantCount: `SELECT count(*)::int AS v FROM information_schema.role_table_grants WHERE grantee = 'innovo_app'`,
  jobGrantCount: `SELECT count(*)::int AS v FROM information_schema.role_table_grants WHERE grantee = 'innovo_app' AND table_schema = 'pgboss'`,
  functionGrants: `SELECT md5(string_agg(format('%s %s', p.oid::regprocedure, p.proacl), '|' ORDER BY p.oid::regprocedure::text)) AS v
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace`,
  functions: `SELECT md5(string_agg(format('%s %s %s %s', p.oid::regprocedure, p.prosecdef, p.proconfig, md5(p.prosrc)), '|'
    ORDER BY p.oid::regprocedure::text)) AS v FROM pg_proc p WHERE p.pronamespace IN ('public'::regnamespace)`,
  functionOwners: `SELECT string_agg(DISTINCT pg_get_userbyid(p.proowner), ',') AS v FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace`,
  tableOwners: `SELECT string_agg(DISTINCT pg_get_userbyid(relowner), ',') AS v FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'v', 'm')`,
  triggers: `SELECT md5(string_agg(format('%s %s %s', tgrelid::regclass, tgname, tgenabled), '|' ORDER BY tgrelid::regclass::text, tgname)) AS v
    FROM pg_trigger WHERE NOT tgisinternal`,
  indexes: `SELECT md5(string_agg(indexdef, '|' ORDER BY indexname)) AS v FROM pg_indexes WHERE schemaname IN ('public', 'pgboss')`,
  constraints: `SELECT md5(string_agg(format('%s %s %s', conrelid::regclass, conname, regexp_replace(pg_get_constraintdef(oid), '[()]', '', 'g')), '|' ORDER BY conrelid::regclass::text, conname)) AS v
    FROM pg_constraint WHERE connamespace IN ('public'::regnamespace)`,
  views: `SELECT md5(string_agg(format('%s %s', c.relname, pg_get_viewdef(c.oid)), '|' ORDER BY c.relname)) AS v
    FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm')`,
  viewOptions: `SELECT md5(string_agg(format('%s %s', relname, reloptions), '|' ORDER BY relname)) AS v
    FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'v'`,
  matviewsPopulated: `SELECT bool_and(ispopulated) AS v FROM pg_matviews WHERE schemaname = 'public'`,
  kpiLatest: `SELECT md5(string_agg(k::text, '|' ORDER BY k.project_id, k.log_type, k.discipline, k.group_name, k.subcontractor, k.status)) AS v FROM mv_kpi_latest k`,
  kpiMonthly: `SELECT md5(string_agg(k::text, '|' ORDER BY k.project_id, k.log_type, k.month)) AS v FROM mv_kpi_monthly k`,
  defaultPrivileges: `SELECT md5(coalesce(string_agg(format('%s %s %s %s', pg_get_userbyid(defaclrole), defaclnamespace::regnamespace, defaclobjtype, defaclacl), '|'
    ORDER BY defaclrole, defaclnamespace, defaclobjtype), '')) AS v FROM pg_default_acl`,
  extensions: `SELECT string_agg(extname || ' ' || extversion, ',' ORDER BY extname) AS v FROM pg_extension`,
  databaseOwner: `SELECT pg_get_userbyid(datdba) AS v FROM pg_database WHERE datname = current_database()`,
  databaseAcl: `SELECT datacl::text AS v FROM pg_database WHERE datname = current_database()`,
  principals: `SELECT md5(coalesce(string_agg(p::text, '|' ORDER BY p.user_id), '')) AS v FROM app_private.principals p`,
};

/** `url`: the cluster superuser, or (Azure, no superuser) the migrator with `options` = '-c app.user_role=SYSTEM'. */
export async function fingerprint(url, options = '') {
  return withClient(url, async (c) => {
    const catalog = {};
    for (const [name, sql] of Object.entries(CATALOG)) catalog[name] = await one(c, sql);
    return { counts: await rowCounts(c), checksums: await checksums(c), catalog };
  }, options);
}

/** Parts that differ between two fingerprints: [] means the restore is identical in everything compared. */
export function differences(source, restored) {
  const out = [];
  for (const part of ['counts', 'checksums', 'catalog']) {
    const keys = new Set([...Object.keys(source[part]), ...Object.keys(restored[part])]);
    for (const key of keys) {
      const a = JSON.stringify(source[part][key]);
      const b = JSON.stringify(restored[part][key]);
      if (a !== b) out.push({ part, key, source: source[part][key] ?? null, restored: restored[part][key] ?? null });
    }
  }
  return out;
}

/** Row-level lists behind the md5 parts, to name what differs (only queried for parts that differ). */
const DETAILS = {
  constraints: `SELECT format('%s %s %s %s', conrelid::regclass, conname, convalidated, regexp_replace(pg_get_constraintdef(oid), '[()]', '', 'g')) AS v
    FROM pg_constraint WHERE connamespace = 'public'::regnamespace`,
  indexes: `SELECT indexdef AS v FROM pg_indexes WHERE schemaname IN ('public', 'pgboss')`,
  policies: `SELECT format('%s.%s %s %s %s %s', schemaname, tablename, policyname, cmd, qual, with_check) AS v FROM pg_policies`,
  tableGrants: `SELECT format('%s.%s %s %s', table_schema, table_name, grantee, privilege_type) AS v FROM information_schema.role_table_grants
    WHERE grantee IN ('innovo_app', 'innovo_api', 'innovo_worker', 'PUBLIC')`,
  functionGrants: `SELECT format('%s %s', p.oid::regprocedure, p.proacl) AS v FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace`,
  triggers: `SELECT format('%s %s %s', tgrelid::regclass, tgname, tgenabled) AS v FROM pg_trigger WHERE NOT tgisinternal`,
  defaultPrivileges: `SELECT format('%s %s %s %s', pg_get_userbyid(defaclrole), defaclnamespace::regnamespace, defaclobjtype, defaclacl) AS v FROM pg_default_acl`,
};

/** For each differing part with a list query: entries only in the source, entries only in the restore. */
export async function explainDifferences(sourceUrl, restoredUrl, diff) {
  const out = {};
  for (const { key } of diff.filter((d) => d.part === 'catalog' && DETAILS[d.key] !== undefined)) {
    const list = (url) => withClient(url, async (c) => (await c.query(DETAILS[key])).rows.map((r) => r.v));
    const [a, b] = [new Set(await list(sourceUrl)), new Set(await list(restoredUrl))];
    out[key] = { onlySource: [...a].filter((x) => !b.has(x)).slice(0, 20), onlyRestored: [...b].filter((x) => !a.has(x)).slice(0, 20) };
  }
  return out;
}
