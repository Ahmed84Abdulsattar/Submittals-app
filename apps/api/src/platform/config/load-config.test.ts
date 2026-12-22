import { describe, expect, it } from 'vitest';
import { ConfigValidationError, loadConfig } from './load-config';
import { PRODUCTION } from './production.fixture';

const SECRET = 'a-very-long-random-session-secret-0123456789';
const minimal = { DATABASE_URL: 'postgresql://app:pw@localhost:5432/submittals', SESSION_SECRET: SECRET };

const issuesOf = (raw: Record<string, string>): string[] => {
  try {
    loadConfig(raw);
  } catch (error) {
    if (error instanceof ConfigValidationError) return error.issues.map((i) => i.variable);
    throw error;
  }
  return [];
};

describe('loadConfig', () => {
  it('applies the documented defaults with only the required variables', () => {
    const config = loadConfig(minimal);
    expect(config.env).toBe('development');
    expect(config.http).toEqual({
      port: 4000,
      allowedOrigins: [],
      docsEnabled: true,
      trustProxy: false,
    });
    expect(config.shutdownGraceSeconds).toBe(25);
    expect(config.auth.loginRateLimitPerIp).toBe(100);
    expect(config.businessTimeZone).toBe('Asia/Dubai');
    expect(config.auth.allowedEmailDomain).toBe('innovogroup.com');
    expect(config.auth.cookieSecure).toBe(false);
    expect(config.allowLogEdits).toBe(true);
    expect(config.storage).toEqual({ driver: 'local', localPath: './var/storage', uploadMaxBytes: 50 * 1024 * 1024 });
    expect(config.sharepoint).toEqual({ enabled: false });
    expect(config.jobs).toEqual({ schema: 'pgboss', migrate: true, poolMax: null });
    expect(config.syncHolds).toEqual({ manyRemoved: 0.2, tooManySkipped: 0.25 });
  });

  it('D68: pool size, pool wait and the portfolio cap have safe defaults and are bounded', () => {
    const config = loadConfig(minimal);
    expect(config.database).toEqual({ url: minimal.DATABASE_URL, poolMax: 20, poolWaitMs: 5000 });
    expect(config.portfolio).toEqual({ maxConcurrent: 2, maxQueued: 4, queueWaitMs: 5000, exportMaxConcurrent: 1 });
    const tuned = loadConfig({ ...minimal, DATABASE_POOL_MAX: '30', DATABASE_POOL_WAIT_MS: '2000', PORTFOLIO_MAX_CONCURRENT: '3', PORTFOLIO_MAX_QUEUED: '0' });
    expect(tuned.database).toMatchObject({ poolMax: 30, poolWaitMs: 2000 });
    expect(tuned.portfolio).toMatchObject({ maxConcurrent: 3, maxQueued: 0 });
    const waits = loadConfig({ ...minimal, PORTFOLIO_QUEUE_WAIT_MS: '3000', PORTFOLIO_EXPORT_MAX_CONCURRENT: '2' });
    expect(waits.portfolio).toMatchObject({ queueWaitMs: 3000, exportMaxConcurrent: 2 });
    expect(issuesOf({ ...minimal, PORTFOLIO_QUEUE_WAIT_MS: '50' })).toEqual(['PORTFOLIO_QUEUE_WAIT_MS']);
    expect(issuesOf({ ...minimal, PORTFOLIO_EXPORT_MAX_CONCURRENT: '0' })).toEqual(['PORTFOLIO_EXPORT_MAX_CONCURRENT']);
    expect(issuesOf({ ...minimal, DATABASE_POOL_MAX: '0' })).toEqual(['DATABASE_POOL_MAX']);
    expect(issuesOf({ ...minimal, DATABASE_POOL_WAIT_MS: '50' })).toEqual(['DATABASE_POOL_WAIT_MS']);
    expect(issuesOf({ ...minimal, PORTFOLIO_MAX_CONCURRENT: '0' })).toEqual(['PORTFOLIO_MAX_CONCURRENT']);
    expect(loadConfig({ ...minimal, JOBS_POOL_MAX: '5' }).jobs.poolMax).toBe(5);
    expect(issuesOf({ ...minimal, JOBS_POOL_MAX: '0' })).toEqual(['JOBS_POOL_MAX']);
  });

  it('reads the sync hold thresholds as whole percent and exposes fractions', () => {
    const config = loadConfig({
      ...minimal,
      SYNC_HOLD_MANY_REMOVED_PERCENT: '30',
      SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT: '10',
    });
    expect(config.syncHolds).toEqual({ manyRemoved: 0.3, tooManySkipped: 0.1 });
    expect(issuesOf({ ...minimal, SYNC_HOLD_MANY_REMOVED_PERCENT: '120' })).toEqual(['SYNC_HOLD_MANY_REMOVED_PERCENT']);
    expect(issuesOf({ ...minimal, SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT: '0.25' })).toEqual([
      'SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT',
    ]);
  });

  it('lets pg-boss run its DDL at start outside production only, unless JOBS_MIGRATE says otherwise (ADR-0019)', () => {
    expect(loadConfig({ ...minimal, NODE_ENV: 'test' }).jobs.migrate).toBe(true);
    expect(loadConfig(PRODUCTION).jobs.migrate).toBe(false);
    expect(loadConfig({ ...PRODUCTION, JOBS_MIGRATE: 'true' }).jobs.migrate).toBe(true);
    expect(loadConfig({ ...minimal, JOBS_MIGRATE: '0' }).jobs.migrate).toBe(false);
    expect(issuesOf({ ...minimal, JOBS_MIGRATE: 'yes' })).toEqual(['JOBS_MIGRATE']);
  });

  it('lists every missing required variable at once', () => {
    expect(issuesOf({})).toEqual(expect.arrayContaining(['DATABASE_URL', 'SESSION_SECRET']));
  });

  it('rejects malformed values', () => {
    expect(issuesOf({ ...minimal, DATABASE_URL: 'mysql://x' })).toEqual(['DATABASE_URL']);
    expect(issuesOf({ ...minimal, SESSION_SECRET: 'short' })).toEqual(['SESSION_SECRET']);
    expect(issuesOf({ ...minimal, ALLOW_LOG_EDITS: 'yes' })).toEqual(['ALLOW_LOG_EDITS']);
    expect(issuesOf({ ...minimal, BUSINESS_TIME_ZONE: 'Mars/Base' })).toEqual(['BUSINESS_TIME_ZONE']);
    expect(issuesOf({ ...minimal, ALLOWED_EMAIL_DOMAIN: '@innovogroup.com' })).toEqual(['ALLOWED_EMAIL_DOMAIN']);
    expect(issuesOf({ ...minimal, ALLOWED_ORIGINS: 'https://ok.example, not-a-url' })).toEqual(['ALLOWED_ORIGINS']);
  });

  it('parses booleans, numbers and lists', () => {
    const config = loadConfig({
      ...minimal,
      ALLOW_LOG_EDITS: 'false',
      PORT: '8080',
      ALLOWED_EMAIL_DOMAIN: ' InnovoGroup.COM ',
      ALLOWED_ORIGINS: 'https://submittals.example.com, http://localhost:3000',
    });
    expect(config.allowLogEdits).toBe(false);
    expect(config.http.port).toBe(8080);
    expect(config.auth.allowedEmailDomain).toBe('innovogroup.com');
    expect(config.http.allowedOrigins).toEqual(['https://submittals.example.com', 'http://localhost:3000']);
  });

  it('requires the SharePoint settings of the chosen auth mode only when sync is enabled', () => {
    const base = {
      ...minimal,
      SHAREPOINT_ENABLED: 'true',
      SHAREPOINT_TENANT_ID: 't',
      SHAREPOINT_CLIENT_ID: 'c',
      SHAREPOINT_SITE_URL: 'https://contoso.sharepoint.com/sites/submittals',
      SHAREPOINT_SD_FOLDER: 'Shop Drawings',
      SHAREPOINT_MS_FOLDER: 'Materials',
    };
    expect(issuesOf({ ...base, SHAREPOINT_AUTH: 'app' })).toEqual(['SHAREPOINT_CLIENT_SECRET']);
    expect(issuesOf({ ...base, SHAREPOINT_AUTH: 'delegated' })).toEqual(['SHAREPOINT_TOKEN_KEY']);
    expect(issuesOf({ ...base, SHAREPOINT_TOKEN_KEY: 'too-short' })).toEqual(['SHAREPOINT_TOKEN_KEY']);
    const app = loadConfig({ ...base, SHAREPOINT_AUTH: 'app', SHAREPOINT_CLIENT_SECRET: 's' });
    expect(app.sharepoint).toMatchObject({ enabled: true, auth: 'app', folders: { SD: 'Shop Drawings', MS: 'Materials' } });
    expect(app.sharepoint.enabled && app.sharepoint.folders).not.toHaveProperty('AB');
    const withAsBuilt = loadConfig({ ...base, SHAREPOINT_AUTH: 'app', SHAREPOINT_CLIENT_SECRET: 's', SHAREPOINT_AB_FOLDER: 'As Built' });
    expect(withAsBuilt.sharepoint).toMatchObject({ folders: { SD: 'Shop Drawings', MS: 'Materials', AB: 'As Built' } });
    expect(issuesOf({ ...minimal, SHAREPOINT_TENANT_ID: '' })).toEqual([]);
  });

  it('requires the Azure settings only for the azure-blob storage driver', () => {
    expect(issuesOf({ ...minimal, STORAGE_DRIVER: 'azure-blob' })).toEqual([
      'AZURE_STORAGE_CONNECTION_STRING',
      'AZURE_STORAGE_CONTAINER',
    ]);
    expect(issuesOf({ ...minimal, STORAGE_DRIVER: 's3' })).toEqual(['STORAGE_DRIVER']);
  });

  it('accepts FIXED_TODAY (tests only) as a calendar date and refuses it in production', () => {
    expect(loadConfig(minimal).fixedToday).toBeNull();
    expect(loadConfig({ ...minimal, FIXED_TODAY: '2026-10-19' }).fixedToday).toBe('2026-10-19');
    expect(issuesOf({ ...minimal, FIXED_TODAY: '2026-13-01' })).toEqual(['FIXED_TODAY']);
    expect(issuesOf({ ...minimal, FIXED_TODAY: '19/10/2026' })).toEqual(['FIXED_TODAY']);
    expect(issuesOf({ ...PRODUCTION, FIXED_TODAY: '2026-10-19' })).toEqual(['FIXED_TODAY']);
  });

  it('refuses placeholder secrets and insecure cookies in production', () => {
    const prod = PRODUCTION;
    expect(loadConfig(prod).auth.cookieSecure).toBe(true);
    expect(issuesOf({ ...prod, SESSION_SECRET: 'change-me-change-me-change-me-change-me' })).toEqual(['SESSION_SECRET']);
    expect(issuesOf({ ...prod, SESSION_COOKIE_SECURE: 'false' })).toEqual(['SESSION_COOKIE_SECURE']);
  });

  it('never puts a value in the error message', () => {
    const secret = 'postgresql-but-not-really://user:TopSecret@db';
    let thrown: unknown;
    try {
      loadConfig({ ...minimal, DATABASE_URL: secret });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(ConfigValidationError);
    expect(String(thrown)).not.toContain('TopSecret');
    expect(JSON.stringify((thrown as ConfigValidationError).issues)).not.toContain('TopSecret');
  });

  it('scans attachments for malware only when MALWARE_SCAN_DRIVER=clamav, which needs CLAMAV_HOST', () => {
    expect(loadConfig(minimal).malwareScan).toEqual({ driver: 'none' });
    const clamav = loadConfig({ ...minimal, MALWARE_SCAN_DRIVER: 'clamav', CLAMAV_HOST: 'clamav' });
    expect(clamav.malwareScan).toEqual({ driver: 'clamav', host: 'clamav', port: 3310 });
    expect(issuesOf({ ...minimal, MALWARE_SCAN_DRIVER: 'clamav' })).toEqual(['CLAMAV_HOST']);
    expect(issuesOf({ ...minimal, MALWARE_SCAN_DRIVER: 'defender' })).toEqual(['MALWARE_SCAN_DRIVER']);
    expect(issuesOf({ ...minimal, MALWARE_SCAN_DRIVER: 'clamav', CLAMAV_HOST: 'c', CLAMAV_PORT: '0' })).toEqual(['CLAMAV_PORT']);
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(loadConfig(minimal))).toBe(true);
  });
});
