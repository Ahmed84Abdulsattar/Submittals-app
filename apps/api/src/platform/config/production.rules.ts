import type { ConfigIssue } from './config-issue';
import type { Env } from './env.schema';

/**
 * NODE_ENV=production refuses development defaults and weak values (D58, ADR-0002): every finding names the variable
 * and what to do, never the value. Development and test keep their convenient defaults.
 */

/** Words that mark a hand-made or copied placeholder secret. */
const PLACEHOLDER_WORDS = ['change-me', 'changeme', 'placeholder', 'example', 'secret', 'password', 'innovo', 'default'];
/** Passwords of the development database (scripts/db, docker-compose.yml) and common defaults. */
const DEV_DB_PASSWORDS = ['innovo', 'postgres', 'password', 'change-me', 'changeme', 'admin'];
const DEV_DB_PORT = '54329';
const MIN_SECRET_BITS = 128;
const SSL_MODES = ['require', 'verify-ca', 'verify-full'];
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '0.0.0.0'];

/** Estimated entropy of a string in bits: Shannon entropy of its characters times its length. */
export function entropyBits(value: string): number {
  const counts = new Map<string, number>();
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  let perChar = 0;
  for (const count of counts.values()) {
    const p = count / value.length;
    perChar -= p * Math.log2(p);
  }
  return perChar * value.length;
}

const issue = (variable: string, message: string): ConfigIssue => ({ variable, message });

function secretIssues(env: Env): ConfigIssue[] {
  const lower = env.SESSION_SECRET.toLowerCase();
  if (PLACEHOLDER_WORDS.some((word) => lower.includes(word)))
    return [issue('SESSION_SECRET', 'looks like a placeholder; generate one with `openssl rand -base64 48`')];
  if (entropyBits(env.SESSION_SECRET) < MIN_SECRET_BITS)
    return [issue('SESSION_SECRET', 'is too weak for production; generate one with `openssl rand -base64 48`')];
  const tokenKey = env.SHAREPOINT_TOKEN_KEY;
  if (tokenKey !== undefined && entropyBits(tokenKey) < MIN_SECRET_BITS)
    return [issue('SHAREPOINT_TOKEN_KEY', 'is too weak for production; generate one with `openssl rand -base64 48`')];
  return [];
}

function originIssues(env: Env): ConfigIssue[] {
  if (env.ALLOWED_ORIGINS.length === 0)
    return [issue('ALLOWED_ORIGINS', 'is required in production: the public https:// address of the web app')];
  const bad = env.ALLOWED_ORIGINS.some((origin) => {
    const url = new URL(origin);
    return url.protocol !== 'https:' || LOCAL_HOSTS.includes(url.hostname);
  });
  return bad ? [issue('ALLOWED_ORIGINS', 'must list https:// public addresses only in production')] : [];
}

function databaseIssues(env: Env): ConfigIssue[] {
  let url: URL;
  try {
    url = new URL(env.DATABASE_URL);
  } catch {
    return [issue('DATABASE_URL', 'is not a valid connection URL')];
  }
  const issues: ConfigIssue[] = [];
  const password = decodeURIComponent(url.password).toLowerCase();
  if (url.port === DEV_DB_PORT || password === '' || DEV_DB_PASSWORDS.includes(password))
    issues.push(issue('DATABASE_URL', 'still points at the development database or uses a default password'));
  const sslMode = url.searchParams.get('sslmode');
  if (url.hostname.endsWith('.database.azure.com') && (sslMode === null || !SSL_MODES.includes(sslMode)))
    issues.push(issue('DATABASE_URL', 'must end with ?sslmode=require for Azure Database for PostgreSQL'));
  return issues;
}

function storageIssues(env: Env): ConfigIssue[] {
  if (env.STORAGE_DRIVER === 'local') {
    const absolute = env.STORAGE_LOCAL_PATH.startsWith('/') || /^[A-Za-z]:[\\/]/.test(env.STORAGE_LOCAL_PATH);
    return absolute ? [] : [issue('STORAGE_LOCAL_PATH', 'must be an absolute path (a mounted volume) in production')];
  }
  const connection = env.AZURE_STORAGE_CONNECTION_STRING ?? '';
  if (/UseDevelopmentStorage=true|devstoreaccount1/i.test(connection))
    return [issue('AZURE_STORAGE_CONNECTION_STRING', 'is the Azurite development account')];
  if (/DefaultEndpointsProtocol=http;|BlobEndpoint=http:/i.test(connection))
    return [issue('AZURE_STORAGE_CONNECTION_STRING', 'must use https in production')];
  return [];
}

function sharepointIssues(env: Env): ConfigIssue[] {
  if (!env.SHAREPOINT_ENABLED) return [];
  const issues: ConfigIssue[] = [];
  // The device-code sign-in lives in the memory of one API process (ADR-0008 A5): fine on a developer's machine only.
  if (env.SHAREPOINT_AUTH === 'delegated')
    issues.push(issue('SHAREPOINT_AUTH', 'must be app in production: the delegated device-code sign-in is for development only'));
  if (env.SHAREPOINT_AUTH === 'app' && env.SHAREPOINT_AB_FOLDER === undefined)
    issues.push(issue('SHAREPOINT_AB_FOLDER', 'is required in production with SHAREPOINT_AUTH=app (the As Built folder)'));
  if (env.SHAREPOINT_SITE_URL !== undefined && !env.SHAREPOINT_SITE_URL.startsWith('https://'))
    issues.push(issue('SHAREPOINT_SITE_URL', 'must be an https:// SharePoint site address'));
  return issues;
}

function switchIssues(env: Env): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  if (env.SESSION_COOKIE_SECURE === 'false' || env.SESSION_COOKIE_SECURE === '0')
    issues.push(issue('SESSION_COOKIE_SECURE', 'must not be false in production'));
  if (env.SESSION_ABSOLUTE_HOURS > 24)
    issues.push(issue('SESSION_ABSOLUTE_HOURS', 'must be at most 24 in production'));
  if (env.FIXED_TODAY !== undefined)
    issues.push(issue('FIXED_TODAY', 'is for tests only and must not be set in production'));
  // Production always runs behind a reverse proxy (Caddy, Azure ingress): without it every client has the proxy's address,
  // so the per-address sign-in limit blocks everyone at once and the addresses in the audit are useless.
  if (env.TRUST_PROXY === false)
    issues.push(issue('TRUST_PROXY', 'is required in production: the reverse proxy in front of the API (compose: 1; Azure: the apps subnet and loopback)'));
  return issues;
}

/** Every production-only finding, in a stable order. Empty outside production. */
export const productionIssues = (env: Env): ConfigIssue[] =>
  env.NODE_ENV !== 'production'
    ? []
    : [
        ...secretIssues(env),
        ...switchIssues(env),
        ...originIssues(env),
        ...databaseIssues(env),
        ...storageIssues(env),
        ...sharepointIssues(env),
      ];
