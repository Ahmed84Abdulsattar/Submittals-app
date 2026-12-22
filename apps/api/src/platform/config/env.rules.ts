import type { ConfigIssue } from './config-issue';
import type { Env } from './env.schema';
import { productionIssues } from './production.rules';

export type { ConfigIssue } from './config-issue';

/** Azure container names: 3-63 lower-case letters, digits and single hyphens, starting and ending alphanumeric. */
const CONTAINER_NAME = /^(?!.*--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

const requireAll = (env: Env, names: readonly (keyof Env)[], because: string): ConfigIssue[] =>
  names
    .filter((name) => env[name] === undefined)
    .map((name) => ({ variable: name, message: `is required when ${because}` }));

const sharepointIssues = (env: Env): ConfigIssue[] => {
  if (!env.SHAREPOINT_ENABLED) return [];
  const common = requireAll(
    env,
    ['SHAREPOINT_TENANT_ID', 'SHAREPOINT_CLIENT_ID', 'SHAREPOINT_SITE_URL', 'SHAREPOINT_SD_FOLDER', 'SHAREPOINT_MS_FOLDER'],
    'SHAREPOINT_ENABLED=true',
  );
  const byMode =
    env.SHAREPOINT_AUTH === 'app'
      ? requireAll(env, ['SHAREPOINT_CLIENT_SECRET'], 'SHAREPOINT_AUTH=app')
      : requireAll(env, ['SHAREPOINT_TOKEN_KEY'], 'SHAREPOINT_AUTH=delegated');
  const weakKey =
    env.SHAREPOINT_TOKEN_KEY !== undefined && env.SHAREPOINT_TOKEN_KEY.length < 32
      ? [{ variable: 'SHAREPOINT_TOKEN_KEY', message: 'must be at least 32 characters (random)' }]
      : [];
  return [...common, ...byMode, ...weakKey];
};

const azureIssues = (env: Env): ConfigIssue[] => {
  const issues: ConfigIssue[] = [];
  const connection = env.AZURE_STORAGE_CONNECTION_STRING;
  if (connection !== undefined && !(/(^|;)\s*AccountName=[^;]+/.test(connection) && /(^|;)\s*AccountKey=[^;]+/.test(connection)))
    issues.push({ variable: 'AZURE_STORAGE_CONNECTION_STRING', message: 'must contain AccountName=...;AccountKey=...' });
  const container = env.AZURE_STORAGE_CONTAINER;
  if (container !== undefined && !CONTAINER_NAME.test(container))
    issues.push({ variable: 'AZURE_STORAGE_CONTAINER', message: 'must be 3-63 lower-case letters, digits or hyphens' });
  return issues;
};

const storageIssues = (env: Env): ConfigIssue[] =>
  env.STORAGE_DRIVER === 'azure-blob'
    ? [
        ...requireAll(env, ['AZURE_STORAGE_CONNECTION_STRING', 'AZURE_STORAGE_CONTAINER'], 'STORAGE_DRIVER=azure-blob'),
        ...azureIssues(env),
      ]
    : [];

const malwareScanIssues = (env: Env): ConfigIssue[] =>
  env.MALWARE_SCAN_DRIVER === 'clamav' ? requireAll(env, ['CLAMAV_HOST'], 'MALWARE_SCAN_DRIVER=clamav') : [];

/** Rules that span several variables (Zod checks each variable on its own). */
export const crossFieldIssues = (env: Env): ConfigIssue[] => [
  ...sharepointIssues(env),
  ...storageIssues(env),
  ...malwareScanIssues(env),
  ...productionIssues(env),
];
