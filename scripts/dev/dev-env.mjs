// Development environment for `pnpm dev` without a .env file (ADR-0014 amendment A1).
// Precedence: the shell's variables > the user's own .env (optional) > the safe dev defaults below.
// Development only: the runner refuses NODE_ENV=production.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** db's embedded PostgreSQL (`pnpm db:local`, scripts/db/local-postgres.mjs; dev-only credentials). */
export const LOCAL_DB = { host: '127.0.0.1', port: Number.parseInt(process.env.LOCAL_PG_PORT ?? '54329', 10) };
export const LOCAL_DATABASE_URL = `postgresql://innovo:innovo@${LOCAL_DB.host}:${LOCAL_DB.port}/innovo`;

/**
 * Development session secret, kept in the git-ignored `var/` folder so a restart of `pnpm dev` keeps the browser's
 * session and its CSRF token valid (a fresh secret per run made every write of an open session fail with 403).
 * Created once, random; development only. Delete the file to end all dev sessions.
 */
export const devSessionSecret = (root) => {
  const file = resolve(root, 'var/dev-session-secret');
  if (existsSync(file)) {
    const saved = readFileSync(file, 'utf8').trim();
    if (saved.length >= 32) return saved;
  }
  const secret = randomBytes(48).toString('base64url');
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
};

/**
 * Safe defaults: local disk storage, no SharePoint, no SMTP (mails are logged), a dev session secret kept in var/
 * (see devSessionSecret). Nothing here is a real credential.
 */
export const devDefaults = (root, localDatabaseUrl) => ({
  NODE_ENV: 'development',
  PORT: '4000',
  LOG_LEVEL: 'info',
  DATABASE_URL: localDatabaseUrl,
  SESSION_SECRET: devSessionSecret(root),
  ALLOWED_ORIGINS: 'http://localhost:3000',
  ALLOWED_EMAIL_DOMAIN: 'innovogroup.com',
  ALLOW_LOG_EDITS: 'true',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_PATH: resolve(root, 'var/storage'),
  SHAREPOINT_ENABLED: 'false',
});

/** Variables of the user's .env, if they created one; the runner never writes it. */
export const readUserEnvFile = (root) => {
  const file = resolve(root, '.env');
  return existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
};

/**
 * Merges the three sources. Returns the environment for the child processes and the names that came from the
 * defaults (printed by the runner, never the values).
 */
export const buildDevEnv = (shellEnv, fileEnv, defaults) => {
  const env = { ...shellEnv };
  for (const [name, value] of Object.entries(fileEnv)) if (env[name] === undefined) env[name] = value;
  const defaulted = [];
  for (const [name, value] of Object.entries(defaults)) {
    if (env[name] === undefined || env[name] === '') {
      env[name] = value;
      defaulted.push(name);
    }
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('pnpm dev is for development only: unset NODE_ENV=production.');
  }
  return { env, defaulted };
};

/** The development environment of this repository (shell > ./.env > defaults). */
export const resolveDevEnv = (shellEnv) =>
  buildDevEnv(shellEnv, readUserEnvFile(ROOT), devDefaults(ROOT, LOCAL_DATABASE_URL));
