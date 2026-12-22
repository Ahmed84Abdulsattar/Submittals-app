import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { startEmbeddedServer } from './embedded-server';
import { createPrismaClient, type PrismaClient } from '../../src/database';
import { withClient } from '../support/pg-client';

/**
 * Integration-test database: a throw-away PostgreSQL 16 with every migration applied, exactly the schema production
 * gets ( runs the same SQL files in the same order). Where the server comes from, in order:
 *   1. TEST_DATABASE_URL: an existing empty database (CI service container); or TEST_DATABASE_SERVER_URL: a running
 *      server (any database URL on it, superuser) where every call creates its own fresh database (fast local runs);
 *   2. Testcontainers, when a Docker engine answers (always in CI: with CI set and no Docker the run fails);
 *   3. embedded-postgres (never in CI): a real PostgreSQL 16 on a free port, no Docker and no admin rights needed.
 *
 *   const db = await startTestDatabase();   // beforeAll
 *   await db.reset();                        // beforeEach: empties every table
 *   await db.stop();                         // afterAll
 *
 * Data migrations: `startTestDatabase({ migrationsBefore: '20261123120000' })` applies only the earlier folders; seed the
 * old state with raw SQL, then `await db.applyRemainingMigrations()`.
 */
export interface TestDatabase {
  /**
   * The runtime connection, as in production (ADR-0019): login `innovo_app_test`, member of the group role `innovo_app`
   * (data privileges only, row-level security applies). Give it to the app under test.
   */
  readonly url: string;
  /** The api-only login (innovo_app, not innovo_worker): SYSTEM is refused to it, as to innovo_api in production. */
  readonly apiUrl: string;
  /** The non-superuser owner that applied the migrations (innovo_migrator in production). */
  readonly migratorUrl: string;
  /** Superuser connection (bypasses row-level security): fixtures, copies, DDL checks. The objects are owned by the
   *  non-superuser `innovo_migrator_test`, which applied the migrations as the migrator does in production. */
  readonly ownerUrl: string;
  /** Prisma client on `ownerUrl`: fixtures and assertions see every row. */
  readonly prisma: PrismaClient;
  /** Which server is running: 'external' | 'docker' | 'embedded'. */
  readonly kind: 'external' | 'docker' | 'embedded';
  /** Truncates every table (keeps the schema, views and functions) and refreshes the KPI views. */
  reset(): Promise<void>;
  /** Applies the folders skipped by `migrationsBefore` (no-op otherwise). */
  applyRemainingMigrations(): Promise<void>;
  stop(): Promise<void>;
}

export interface TestDatabaseOptions {
  /** Apply only migration folders whose name sorts before this prefix. */
  readonly migrationsBefore?: string;
}

const MIGRATIONS_DIR = resolve(import.meta.dirname, '../../prisma/migrations');
const POSTGRES_IMAGE = 'postgres:16-alpine';

const externalUrl = (): string | undefined => process.env['TEST_DATABASE_URL'] || undefined;
const serverUrl = (): string | undefined => process.env['TEST_DATABASE_SERVER_URL'] || undefined;

/** A fresh database on a running server (TEST_DATABASE_SERVER_URL); dropped on stop. */
async function freshDatabaseOn(server: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const name = `innovo_t_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  // UTF8 whatever the server's template1 says (a Windows cluster defaults to WIN1252), as production.
  await withClient(server, (client) =>
    client.query(`CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`));
  const url = new URL(server);
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    stop: async () => void (await withClient(server, (client) => client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`))),
  };
}

function isDockerAvailable(): boolean {
  return spawnSync('docker', ['info'], { stdio: 'ignore', timeout: 8_000 }).status === 0;
}

async function startServer(): Promise<{ url: string; kind: TestDatabase['kind']; stop: () => Promise<void> }> {
  const external = externalUrl();
  if (external !== undefined) return { url: external, kind: 'external', stop: async () => undefined };
  const shared = serverUrl();
  if (shared !== undefined) return { ...(await freshDatabaseOn(shared)), kind: 'external' };
  if (isDockerAvailable()) {
    const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
    return { url: container.getConnectionUri(), kind: 'docker', stop: async () => void (await container.stop()) };
  }
  // The CI job promises PostgreSQL in a container: without Docker it fails instead of quietly using another server.
  if (process.env['CI']) throw new Error('CI is set but Docker does not answer: the integration job needs Testcontainers.');
  const embedded = await startEmbeddedServer();
  return { ...embedded, kind: 'embedded' };
}

export async function startTestDatabase(options: TestDatabaseOptions = {}): Promise<TestDatabase> {
  const server = await startServer();
  const folders = migrationFolders();
  const cut = options.migrationsBefore;
  const first = cut === undefined ? folders : folders.filter((name) => name < cut);
  const { appUrl, apiUrl, migratorUrl } = await ensureRoles(server.url);
  await applyMigrations(migratorUrl, first);
  const prisma = createPrismaClient(server.url);
  await prisma.$connect();

  return {
    url: appUrl,
    apiUrl,
    migratorUrl,
    ownerUrl: server.url,
    kind: server.kind,
    prisma,
    reset: () => truncateAll(prisma),
    applyRemainingMigrations: () => applyMigrations(migratorUrl, folders.slice(first.length)),
    stop: async () => {
      await prisma.$disconnect();
      await server.stop();
    },
  };
}

function migrationFolders(): string[] {
  return readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function applyMigrations(url: string, folders: readonly string[]): Promise<void> {
  await withClient(url, async (client) => {
    for (const folder of folders) {
      await client.query(readFileSync(resolve(MIGRATIONS_DIR, folder, 'migration.sql'), 'utf8'));
    }
  });
}

const APP_LOGIN = 'innovo_app_test';
const API_LOGIN = 'innovo_api_test';
const MIGRATOR_LOGIN = 'innovo_migrator_test';
/** Throw-away cluster only: the password of every test login is its name. */
const LOGINS: Record<string, readonly string[]> = {
  // The tests run the api and the in-memory jobs in one process, so this login is both a runtime and a worker login.
  [APP_LOGIN]: ['innovo_app', 'innovo_worker'],
  [API_LOGIN]: ['innovo_app'],
  [MIGRATOR_LOGIN]: ['innovo_migrator'],
};

const withLogin = (url: string, user: string): string => {
  const copy = new URL(url);
  copy.username = user;
  copy.password = user;
  return copy.toString();
};

/**
 * The roles of production (ADR-0019, docs/ops/db-roles.sql) on the test server: the groups innovo_app, innovo_worker and
 * innovo_migrator (NOLOGIN here; created if missing), a NON-superuser migrator login that owns the database and applies
 * the migrations (so a migration that needs superuser, or a data migration that forgets `SET app.user_role = 'SYSTEM'`
 * under FORCE, fails here too), the runtime login of the app under test (api + worker) and an api-only login.
 * Idempotent (roles are cluster-wide; an external server may be reused).
 */
async function ensureRoles(superUrl: string): Promise<{ appUrl: string; apiUrl: string; migratorUrl: string }> {
  const statements = ['innovo_app', 'innovo_worker', 'innovo_migrator'].map(
    (group) => `IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${group}') THEN CREATE ROLE ${group} NOLOGIN; END IF;`,
  );
  for (const [login, groups] of Object.entries(LOGINS)) {
    statements.push(`IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${login}') THEN
      CREATE ROLE ${login} LOGIN PASSWORD '${login}' NOSUPERUSER NOCREATEROLE NOBYPASSRLS; END IF;`);
    for (const group of groups) statements.push(`GRANT ${group} TO ${login};`);
  }
  statements.push(`EXECUTE format('ALTER DATABASE %I OWNER TO ${MIGRATOR_LOGIN}', current_database());`);
  // As db-roles.sql: no PUBLIC access to the database; temp tables for the migrator only.
  statements.push(`EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database());`);
  statements.push(`EXECUTE format('GRANT CONNECT ON DATABASE %I TO innovo_app', current_database());`);
  statements.push(`EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO innovo_migrator', current_database());`);
  await withClient(superUrl, (client) => client.query(`DO $$ BEGIN ${statements.join(' ')} END $$`));
  return {
    appUrl: withLogin(superUrl, APP_LOGIN),
    apiUrl: withLogin(superUrl, API_LOGIN),
    migratorUrl: withLogin(superUrl, MIGRATOR_LOGIN),
  };
}

async function truncateAll(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\\_prisma%'`,
  );
  const tables = rows.map((row) => `"${row.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
  await prisma.$executeRawUnsafe('SELECT refresh_kpi_views()');
}
