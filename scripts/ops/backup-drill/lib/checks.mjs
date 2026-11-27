// "The app works on the restored database" checks of the backup / DR drill, on the production logins (ADR-0019):
// the api login signs a user in the way the API does (AUTH lookup by e-mail, argon2id verify of the stored hash), then
// reads under row-level security as an ADMIN, as an ENGINEER member of some projects and with a forged SYSTEM marker;
// the worker login reaches the job queue; append-only tables still refuse changes. Each check is { name, ok, detail }.
import { apiRequire, withClient } from './cluster.mjs';

const argon2 = apiRequire('@node-rs/argon2');

/** Runs `work` in a transaction with the app's two session settings, rolled back at the end. */
async function as(client, userId, role, work) {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('app.user_id', $1, true), set_config('app.user_role', $2, true)`, [userId, role]);
    return await work();
  } finally {
    await client.query('ROLLBACK');
  }
}

const count = async (client, sql, params = []) => Number((await client.query(sql, params)).rows[0]?.n ?? -1);

async function signIn(client, email, password) {
  const user = await as(client, '', 'AUTH', async () =>
    (await client.query(`SELECT id, role::text AS role, status::text AS status, password_hash FROM users WHERE email = $1`, [email])).rows[0]);
  if (user === undefined) return { ok: false, detail: 'user not visible to the sign-in (AUTH)' };
  const verified = await argon2.verify(user.password_hash, password);
  return { ok: verified && user.status === 'ACTIVE', detail: `${user.role}, ${user.status}, password ${verified ? 'verified' : 'WRONG'}`, user };
}

async function apiChecks(client, { admin, engineer, memberProjects, totalProjects }) {
  const checks = [];
  const login = await client.query(`SELECT current_user AS u, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user`);
  const me = login.rows[0];
  checks.push({ name: 'api login connects, not superuser, no BYPASSRLS', ok: me.u === 'innovo_api' && !me.rolsuper && !me.rolbypassrls, detail: me.u });
  const a = await signIn(client, admin.email, admin.password);
  checks.push({ name: 'admin signs in (AUTH lookup + argon2id verify)', ok: a.ok, detail: a.detail });
  const e = await signIn(client, engineer.email, engineer.password);
  checks.push({ name: 'engineer signs in', ok: e.ok, detail: e.detail });
  if (a.user !== undefined) {
    const seen = await as(client, a.user.id, 'ADMIN', () => count(client, 'SELECT count(*) AS n FROM projects'));
    checks.push({ name: 'admin sees every project', ok: seen === totalProjects, detail: `${seen} of ${totalProjects}` });
  }
  if (e.user !== undefined) {
    const [projects, rows, kpi, foreign] = await as(client, e.user.id, 'ENGINEER', async () => [
      await count(client, 'SELECT count(*) AS n FROM projects'),
      await count(client, 'SELECT count(DISTINCT project_id) AS n FROM submittal_rows'),
      await count(client, 'SELECT count(DISTINCT project_id) AS n FROM v_kpi_latest'),
      await count(client, 'SELECT count(*) AS n FROM submittal_rows WHERE NOT (project_id = ANY ($1::uuid[]))', [memberProjects]),
    ]);
    checks.push({ name: 'engineer sees only member projects (projects, rows, KPI view)', ok: projects === memberProjects.length
      && rows === memberProjects.length && kpi === memberProjects.length && foreign === 0, detail: `${projects}/${rows}/${kpi}, foreign rows ${foreign}` });
    const appended = await as(client, e.user.id, 'ENGINEER', async () => {
      const target = (await client.query(`SELECT id, project_id FROM submittal_rows LIMIT 1`)).rows[0];
      await client.query(`INSERT INTO comments (project_id, submittal_id, author_id, body) VALUES ($1, $2, $3, 'after restore')`,
        [target.project_id, target.id, e.user.id]);
      return true;
    }).catch((err) => err.message);
    checks.push({ name: 'engineer writes a comment on a member project', ok: appended === true, detail: String(appended) });
  }
  const forged = await as(client, '', 'SYSTEM', () => count(client, 'SELECT count(*) AS n FROM submittal_rows'));
  checks.push({ name: 'api login claiming SYSTEM sees nothing', ok: forged === 0, detail: `${forged} rows` });
  const audit = await as(client, a.user?.id ?? '', 'ADMIN', () => client.query(`UPDATE audit_log SET action = 'x'`).then(() => 'updated', (err) => err.code));
  checks.push({ name: 'audit_log stays append-only for the runtime', ok: audit === '42501', detail: String(audit) });
  return checks;
}

async function workerChecks(client) {
  const checks = [];
  const jobs = await as(client, '', 'SYSTEM', async () => {
    const tables = await count(client, `SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'pgboss'`);
    const job = await client.query('SELECT count(*)::int AS n FROM pgboss.job').then((r) => r.rows[0].n, (err) => `refused: ${err.message}`);
    const rows = await count(client, 'SELECT count(*) AS n FROM submittal_rows');
    return { tables, job, rows };
  });
  checks.push({ name: 'worker reads the job queue (pgboss)', ok: jobs.tables > 0 && typeof jobs.job === 'number', detail: `${jobs.tables} tables, job: ${jobs.job}` });
  checks.push({ name: 'worker as SYSTEM sees every row', ok: jobs.rows > 0, detail: `${jobs.rows} rows` });
  return checks;
}

export async function appChecks(urls, people) {
  const api = await withClient(urls.api, (c) => apiChecks(c, people));
  const worker = await withClient(urls.worker, (c) => workerChecks(c));
  return [...api, ...worker];
}
