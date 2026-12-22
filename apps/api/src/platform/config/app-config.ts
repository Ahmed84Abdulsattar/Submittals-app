import type { Env } from './env.schema';

/**
 * Typed, validated configuration injected as `APP_CONFIG`. Grouped by concern so an adapter receives only
 * its own slice (e.g. the Graph adapter gets `config.sharepoint`). Read-only: built once at startup.
 */
export interface AppConfig {
  readonly env: 'development' | 'test' | 'production';
  readonly http: {
    readonly port: number;
    /** Browser origins allowed to call write routes; empty = the API's own host only. */
    readonly allowedOrigins: readonly string[];
    readonly docsEnabled: boolean;
    /** Express `trust proxy`: false, a hop count or a list of trusted proxy addresses / CIDRs. */
    readonly trustProxy: false | number | readonly string[];
  };
  /** SIGTERM: time to finish open requests (API) and running jobs (worker) before the process exits. */
  readonly shutdownGraceSeconds: number;
  readonly logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  /** IANA zone that defines the business "today" (report date) and month boundaries. */
  readonly businessTimeZone: string;
  /** Tests only (FIXED_TODAY): the business "today" the clock is moved to; null = the real date. */
  readonly fixedToday: string | null;
  readonly database: {
    readonly url: string;
    /** D68: connections of the process's pool (DATABASE_POOL_MAX). */
    readonly poolMax: number;
    /** D68: wait for a free connection before the request is refused (DATABASE_POOL_WAIT_MS). */
    readonly poolWaitMs: number;
  };
  /** D68: concurrency cap of the heavy portfolio routes, per process. */
  readonly portfolio: {
    readonly maxConcurrent: number;
    readonly maxQueued: number;
    readonly queueWaitMs: number;
    /** Concurrent Excel exports (PORTFOLIO_EXPORT_MAX_CONCURRENT, name kept; ADR-0031). */
    readonly exportMaxConcurrent: number;
  };
  readonly jobs: {
    readonly schema: string;
    /** pg-boss creates / migrates its schema at start (JOBS_MIGRATE; default false in production, ADR-0019). */
    readonly migrate: boolean;
    /** D68: pg-boss pool size (JOBS_POOL_MAX); null = the role's default (api 3, worker 8). */
    readonly poolMax: number | null;
  };
  readonly auth: {
    readonly sessionSecret: string;
    /** Sliding idle expiry of a session. */
    readonly sessionIdleMinutes: number;
    /** Absolute lifetime of a session from sign-in. */
    readonly sessionAbsoluteHours: number;
    readonly cookieSecure: boolean;
    readonly allowedEmailDomain: string;
    /** Sign-in attempts per client address per 15 minutes (each API replica counts on its own). */
    readonly loginRateLimitPerIp: number;
  };
  /** ADR-0012 kill switch for Technical Manager corrections. */
  readonly allowLogEdits: boolean;
  readonly storage:
    | { readonly driver: 'local'; readonly localPath: string; readonly uploadMaxBytes: number }
    | {
        readonly driver: 'azure-blob';
        readonly connectionString: string;
        readonly container: string;
        readonly uploadMaxBytes: number;
      };
  /** Optional malware scan of attachments (MALWARE_SCAN_DRIVER; off by default, owner decision 21 Dec 2026). */
  readonly malwareScan:
    | { readonly driver: 'none' }
    | { readonly driver: 'clamav'; readonly host: string; readonly port: number };
  readonly sharepoint: SharePointConfig;
  /**
   * Sync holds (ADR-0008 A1) as fractions 0..1: a run is held when removed rows ÷ stored rows > `manyRemoved`, or
   * skipped rows ÷ file rows > `tooManySkipped`. From SYNC_HOLD_*_PERCENT (defaults 20 and 25).
   */
  readonly syncHolds: { readonly manyRemoved: number; readonly tooManySkipped: number };
}

export type SharePointConfig =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly auth: 'delegated' | 'app';
      readonly tenantId: string;
      readonly clientId: string;
      readonly clientSecret: string | null;
      readonly tokenKey: string | null;
      readonly siteUrl: string;
      /** AB is optional (ADR-0015): absent = As Built logs are not watched on SharePoint (manual upload still works). */
      readonly folders: { readonly SD: string; readonly MS: string; readonly AB?: string };
      readonly pollMinutes: number;
    };

/** Throws only on a programming error: `crossFieldIssues` has already checked every required value. */
const must = (value: string | undefined, name: string): string => {
  if (value === undefined) throw new TypeError(`${name} was not validated`);
  return value;
};

const toStorage = (env: Env): AppConfig['storage'] => {
  const uploadMaxBytes = env.UPLOAD_MAX_MB * 1024 * 1024;
  return env.STORAGE_DRIVER === 'local'
    ? { driver: 'local', localPath: env.STORAGE_LOCAL_PATH, uploadMaxBytes }
    : {
        driver: 'azure-blob',
        connectionString: must(env.AZURE_STORAGE_CONNECTION_STRING, 'AZURE_STORAGE_CONNECTION_STRING'),
        container: must(env.AZURE_STORAGE_CONTAINER, 'AZURE_STORAGE_CONTAINER'),
        uploadMaxBytes,
      };
};

const toMalwareScan = (env: Env): AppConfig['malwareScan'] =>
  env.MALWARE_SCAN_DRIVER === 'none'
    ? { driver: 'none' }
    : { driver: 'clamav', host: must(env.CLAMAV_HOST, 'CLAMAV_HOST'), port: env.CLAMAV_PORT };

const toSharePoint = (env: Env): SharePointConfig =>
  !env.SHAREPOINT_ENABLED
    ? { enabled: false }
    : {
        enabled: true,
        auth: env.SHAREPOINT_AUTH,
        tenantId: must(env.SHAREPOINT_TENANT_ID, 'SHAREPOINT_TENANT_ID'),
        clientId: must(env.SHAREPOINT_CLIENT_ID, 'SHAREPOINT_CLIENT_ID'),
        clientSecret: env.SHAREPOINT_CLIENT_SECRET ?? null,
        tokenKey: env.SHAREPOINT_TOKEN_KEY ?? null,
        siteUrl: must(env.SHAREPOINT_SITE_URL, 'SHAREPOINT_SITE_URL'),
        folders: {
          SD: must(env.SHAREPOINT_SD_FOLDER, 'SHAREPOINT_SD_FOLDER'),
          MS: must(env.SHAREPOINT_MS_FOLDER, 'SHAREPOINT_MS_FOLDER'),
          ...(env.SHAREPOINT_AB_FOLDER === undefined ? {} : { AB: env.SHAREPOINT_AB_FOLDER }),
        },
        pollMinutes: env.SHAREPOINT_POLL_MINUTES,
      };

const flag = (value: string | undefined, fallback: boolean): boolean =>
  value === undefined ? fallback : value === 'true' || value === '1';

const cookieSecure = (env: Env): boolean =>
  env.SESSION_COOKIE_SECURE === undefined
    ? env.NODE_ENV === 'production'
    : env.SESSION_COOKIE_SECURE === 'true' || env.SESSION_COOKIE_SECURE === '1';

const toAuth = (env: Env): AppConfig['auth'] => ({
  sessionSecret: env.SESSION_SECRET,
  sessionIdleMinutes: env.SESSION_IDLE_MINUTES,
  sessionAbsoluteHours: env.SESSION_ABSOLUTE_HOURS,
  cookieSecure: cookieSecure(env),
  allowedEmailDomain: env.ALLOWED_EMAIL_DOMAIN,
  loginRateLimitPerIp: env.LOGIN_RATE_LIMIT_PER_IP,
});

export const toAppConfig = (env: Env): AppConfig => ({
  env: env.NODE_ENV,
  http: {
    port: env.PORT,
    allowedOrigins: env.ALLOWED_ORIGINS,
    docsEnabled: flag(env.API_DOCS_ENABLED, env.NODE_ENV !== 'production'),
    trustProxy: env.TRUST_PROXY,
  },
  shutdownGraceSeconds: env.SHUTDOWN_GRACE_SECONDS,
  logLevel: env.LOG_LEVEL,
  businessTimeZone: env.BUSINESS_TIME_ZONE,
  fixedToday: env.FIXED_TODAY ?? null,
  database: { url: env.DATABASE_URL, poolMax: env.DATABASE_POOL_MAX, poolWaitMs: env.DATABASE_POOL_WAIT_MS },
  portfolio: {
    maxConcurrent: env.PORTFOLIO_MAX_CONCURRENT,
    maxQueued: env.PORTFOLIO_MAX_QUEUED,
    queueWaitMs: env.PORTFOLIO_QUEUE_WAIT_MS,
    exportMaxConcurrent: env.PORTFOLIO_EXPORT_MAX_CONCURRENT,
  },
  jobs: {
    schema: env.JOBS_SCHEMA,
    migrate: flag(env.JOBS_MIGRATE, env.NODE_ENV !== 'production'),
    poolMax: env.JOBS_POOL_MAX ?? null,
  },
  auth: toAuth(env),
  allowLogEdits: env.ALLOW_LOG_EDITS,
  storage: toStorage(env),
  malwareScan: toMalwareScan(env),
  sharepoint: toSharePoint(env),
  syncHolds: {
    manyRemoved: env.SYNC_HOLD_MANY_REMOVED_PERCENT / 100,
    tooManySkipped: env.SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT / 100,
  },
});
