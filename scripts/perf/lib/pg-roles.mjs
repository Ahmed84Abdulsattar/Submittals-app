// Database roles of production (ADR-0019) on the throw-away performance cluster. Mirrors docs/ops/db-roles.sql
// sections 1-5 statement by statement (psql is not shipped with embedded-postgres, so the meta-commands are unrolled
// here): migrator owns the schema, innovo_api / innovo_worker are DML-only members of innovo_app, row-level security
// applies to both, connection limits as in production.
import { apiRequire } from './common.mjs';

const pg = apiRequire('pg');

/** Passwords are random base64url (no quote can occur); doubled quotes anyway, as a literal. */
const literal = (text) => `'${String(text).replaceAll("'", "''")}'`;
const ident = (text) => `"${String(text).replaceAll('"', '""')}"`;

export async function withClient(url, work) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Creates the roles and grants of docs/ops/db-roles.sql on `database`, connected as the cluster superuser. */
export async function applyDbRoles(superUrl, database, passwords, jobsSchema = 'pgboss') {
  const flags = 'NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
  const db = ident(database);
  const statements = [
    `CREATE ROLE innovo_migrator LOGIN ${flags} PASSWORD ${literal(passwords.migrator)}`,
    `CREATE ROLE innovo_app NOLOGIN ${flags}`,
    `CREATE ROLE innovo_api LOGIN ${flags} PASSWORD ${literal(passwords.api)}`,
    `CREATE ROLE innovo_worker LOGIN ${flags} PASSWORD ${literal(passwords.worker)}`,
    'GRANT innovo_app TO innovo_api',
    'GRANT innovo_app TO innovo_worker',
    'GRANT innovo_migrator TO CURRENT_USER',
    'ALTER ROLE innovo_api CONNECTION LIMIT 120',
    'ALTER ROLE innovo_worker CONNECTION LIMIT 40',
    'ALTER ROLE innovo_migrator CONNECTION LIMIT 5',
    `ALTER DATABASE ${db} OWNER TO innovo_migrator`,
    'GRANT USAGE, CREATE ON SCHEMA public TO innovo_migrator',
    `REVOKE ALL ON DATABASE ${db} FROM PUBLIC`,
    `GRANT CONNECT, TEMPORARY ON DATABASE ${db} TO innovo_migrator`,
    `GRANT CONNECT ON DATABASE ${db} TO innovo_app`,
    `REVOKE TEMPORARY ON DATABASE ${db} FROM innovo_app`,
    'REVOKE CREATE ON SCHEMA public FROM PUBLIC',
    'CREATE EXTENSION IF NOT EXISTS pg_trgm',
    `CREATE SCHEMA IF NOT EXISTS ${ident(jobsSchema)} AUTHORIZATION innovo_migrator`,
    `GRANT USAGE ON SCHEMA ${ident(jobsSchema)} TO innovo_app`,
    `ALTER DEFAULT PRIVILEGES FOR ROLE innovo_migrator IN SCHEMA ${ident(jobsSchema)} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO innovo_app`,
    `ALTER DEFAULT PRIVILEGES FOR ROLE innovo_migrator IN SCHEMA ${ident(jobsSchema)} GRANT USAGE, SELECT ON SEQUENCES TO innovo_app`,
    `ALTER DEFAULT PRIVILEGES FOR ROLE innovo_migrator IN SCHEMA ${ident(jobsSchema)} GRANT EXECUTE ON FUNCTIONS TO innovo_app`,
  ];
  const dbUrl = new URL(superUrl);
  dbUrl.pathname = `/${database}`;
  await withClient(dbUrl.toString(), async (client) => {
    for (const sql of statements) await client.query(sql);
  });
}

/** Re-applies the runtime grants on the job schema after `pg-boss migrate` created its tables (db-roles.sql section 5). */
export async function grantJobTables(superUrl, database, jobsSchema = 'pgboss') {
  const dbUrl = new URL(superUrl);
  dbUrl.pathname = `/${database}`;
  const s = ident(jobsSchema);
  await withClient(dbUrl.toString(), async (client) => {
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${s} TO innovo_app`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${s} TO innovo_app`);
    await client.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${s} TO innovo_app`);
  });
}

/** Proof for the report: the runtime login cannot bypass row-level security and is not a superuser. */
export async function describeRoles(superUrl) {
  return withClient(superUrl, async (client) => {
    const { rows } = await client.query(
      `SELECT rolname AS role, rolcanlogin AS login, rolsuper AS superuser, rolbypassrls AS bypassrls, rolconnlimit AS conn_limit
       FROM pg_roles WHERE rolname LIKE 'innovo\\_%' ORDER BY 1`,
    );
    return rows;
  });
}

/** Encoding and collation of the database (UTF8 / C expected, as on Azure). */
export function serverEncoding(superUrl) {
  return withClient(superUrl, async (client) => {
    const { rows } = await client.query("SELECT current_setting('server_encoding') AS encoding, datcollate AS collate FROM pg_database WHERE datname = current_database()");
    return rows[0];
  });
}

/** Connections of the platform's roles right now, by role and state (sampled during runs). */
export async function connectionCounts(client, database) {
  const { rows } = await client.query(
    `SELECT usename AS role, coalesce(state, 'none') AS state, count(*)::int AS n
     FROM pg_stat_activity WHERE datname = $1 AND usename LIKE 'innovo\\_%' GROUP BY 1, 2`,
    [database],
  );
  return rows;
}

export { pg };
