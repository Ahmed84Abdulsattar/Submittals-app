import { resolve } from 'node:path';

export interface SeedEnv {
  readonly databaseUrl: string;
  readonly adminEmail: string;
  readonly adminName: string;
  /** ALLOWED_EMAIL_DOMAIN, lower case (ADR-0013). */
  readonly allowedDomain: string;
  /** Directory with sd-lists.csv and ms-lists.csv. */
  readonly referenceDataDir: string;
}

/** docs/data/reference of the repository, from apps/api (the image sets REFERENCE_DATA_DIR instead). */
const referenceDirOf = (apiRoot: string): string => resolve(apiRoot, '../../docs/data/reference');
const DEFAULT_API_ROOT = resolve(import.meta.dirname, '../../..');
/** The `pnpm db:local` database (scripts/db/local-postgres.mjs); used only outside production when DATABASE_URL is unset. */
const DEV_DATABASE_URL = 'postgresql://innovo:innovo@localhost:54329/innovo';

/**
 * The seed CLI is a stand-alone entry point (it does not boot Nest), so it reads its few variables itself:
 * DATABASE_URL (required in production; defaults to the local dev database otherwise), ALLOWED_EMAIL_DOMAIN (default
 * innovogroup.com, ADR-0013), SEED_ADMIN_EMAIL, SEED_ADMIN_NAME, REFERENCE_DATA_DIR (the Docker image copies
 * docs/data/reference and sets it).
 */
export function readSeedEnv(env: NodeJS.ProcessEnv = process.env, apiRoot: string = DEFAULT_API_ROOT): SeedEnv {
  const configured = env['DATABASE_URL'];
  const missing = configured === undefined || configured === '';
  if (missing && env['NODE_ENV'] === 'production') throw new Error('DATABASE_URL is not set.');
  const databaseUrl = missing ? DEV_DATABASE_URL : configured;

  const domain = (env['ALLOWED_EMAIL_DOMAIN'] ?? 'innovogroup.com').trim().toLowerCase();
  const adminEmail = (env['SEED_ADMIN_EMAIL'] ?? `admin@${domain}`).trim().toLowerCase();
  if (!adminEmail.endsWith(`@${domain}`)) {
    throw new Error(`SEED_ADMIN_EMAIL must end with @${domain} (ALLOWED_EMAIL_DOMAIN, ADR-0013).`);
  }
  return {
    databaseUrl,
    adminEmail,
    adminName: env['SEED_ADMIN_NAME'] ?? 'Administrator',
    allowedDomain: domain,
    referenceDataDir: env['REFERENCE_DATA_DIR'] ?? referenceDirOf(apiRoot),
  };
}
