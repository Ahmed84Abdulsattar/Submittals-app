// Source database of the backup / DR drill, built the way production is: the go-live roles script (docs/ops/db-roles.sql),
// `prisma migrate deploy` and `pg-boss migrate` as the non-superuser migrator, the reference seed and the first admin
// through the operations CLI (src/database/seed/cli.ts, = `node dist/db.js` in the image), then the volume data set of
// apps/api/test/dbtests/volume.sql and one ENGINEER with a known password who is a member of some projects.
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { API_ROOT, ROOT, apiRequire, applyDbRoles, childEnv, psql, run, withClient } from './cluster.mjs';

const argon2 = apiRequire('@node-rs/argon2');
/** Copy of ARGON2_OPTIONS in apps/api/src/database/password-hash.ts (the source of truth; this .mjs cannot import TS). */
const ARGON2 = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
const VOLUME_SQL = resolve(ROOT, 'apps/api/test/dbtests/volume.sql');
export const ADMIN_EMAIL = 'drill.admin@innovogroup.com';
export const ENGINEER_EMAIL = 'drill.engineer@innovogroup.com';

export const randomSecret = () => randomBytes(24).toString('base64url');

export function roleUrls(cluster, database, passwords) {
  return {
    super: cluster.url(database),
    migrator: cluster.url(database, 'innovo_migrator', passwords.migrator),
    api: cluster.url(database, 'innovo_api', passwords.api),
    worker: cluster.url(database, 'innovo_worker', passwords.worker),
  };
}

/** prisma migrate deploy as the migrator (what `node dist/db.js migrate` runs in the image). */
export function migrateDeploy(pgBin, migratorUrl, command = 'deploy') {
  const cli = apiRequire.resolve('prisma/build/index.js');
  return run(process.execPath, [cli, 'migrate', command], { cwd: API_ROOT, env: childEnv(pgBin, migratorUrl) });
}

function pgBossMigrate(pgBin, migratorUrl) {
  const cli = resolve(API_ROOT, 'node_modules/pg-boss/dist/cli.js');
  return run(process.execPath, [cli, 'migrate'], {
    cwd: API_ROOT, env: childEnv(pgBin, migratorUrl, { PGBOSS_DATABASE_URL: migratorUrl, PGBOSS_SCHEMA: 'pgboss' }),
  });
}

const opsCli = (pgBin, migratorUrl, args) =>
  run(process.execPath, ['--import', 'tsx', 'src/database/seed/cli.ts', ...args], { cwd: API_ROOT, env: childEnv(pgBin, migratorUrl) });

/** Builds the source database; returns the people the app checks sign in as and the timings of each step. */
export async function prepareSource({ cluster, pgBin, database, passwords, projects, rowsPerLog, log }) {
  await cluster.createDatabase(database);
  const urls = roleUrls(cluster, database, passwords);
  const steps = {};
  steps.roles = applyDbRoles(pgBin, urls.super, passwords).ms;
  log('roles (db-roles.sql) applied; migrating as innovo_migrator');
  steps.migrate = migrateDeploy(pgBin, urls.migrator).ms;
  steps.pgBoss = pgBossMigrate(pgBin, urls.migrator).ms;
  steps.rolesAgain = applyDbRoles(pgBin, urls.super, passwords).ms; // section 5: grants on the new job tables
  steps.seed = opsCli(pgBin, urls.migrator, ['seed']).ms;
  const created = opsCli(pgBin, urls.migrator, ['admin:create', '--email', ADMIN_EMAIL, '--name', 'Drill Admin']);
  const adminPassword = /password:\s+(\S+)/.exec(created.stdout)?.[1];
  if (adminPassword === undefined) throw new Error('admin:create did not print the one-time password');
  log(`reference lists and first admin created; loading ${projects} projects x 3 logs x ${rowsPerLog} rows`);
  const adminId = await withClient(urls.super, async (c) => (await c.query('SELECT id FROM users WHERE email = $1', [ADMIN_EMAIL])).rows[0].id);
  steps.volume = psql(pgBin, urls.super, ['-f', VOLUME_SQL, '-c', `SELECT pg_temp.dbt_volume(${Number(projects)}, ${Number(rowsPerLog)}, '${adminId}'::uuid)`,
    '-c', 'SELECT refresh_kpi_views()', '-c', 'VACUUM ANALYZE']).ms;
  const engineer = await addEngineer(urls.super);
  return { urls, steps, admin: { email: ADMIN_EMAIL, password: adminPassword }, engineer: engineer.person,
    memberProjects: engineer.projectIds, totalProjects: projects };
}

async function addEngineer(superUrl) {
  const password = randomSecret();
  const hash = await argon2.hash(password, ARGON2);
  return withClient(superUrl, async (c) => {
    const { rows: [user] } = await c.query(`INSERT INTO users (email, name, role, password_hash, must_change_password)
      VALUES ($1, 'Drill Engineer', 'ENGINEER', $2, false) RETURNING id`, [ENGINEER_EMAIL, hash]);
    const { rows } = await c.query(`INSERT INTO project_members (project_id, user_id)
      SELECT id, $1 FROM projects ORDER BY code LIMIT 10 RETURNING project_id`, [user.id]);
    return { person: { email: ENGINEER_EMAIL, password }, projectIds: rows.map((r) => r.project_id) };
  });
}
