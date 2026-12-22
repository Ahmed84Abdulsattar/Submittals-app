import { z } from 'zod';

/**
 * Every environment variable the API and the worker read (docs/02 §7, ADR-0002, ADR-0008, ADR-0013, ADR-0014).
 * `.env.example` at the repo root documents each one. Nothing else in apps/api reads process.env (ESLint).
 */

const bool = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .default(fallback ? 'true' : 'false')
    .transform((v) => v === 'true' || v === '1');

const optionalText = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v));

const int = (fallback: number, min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);

const isValidTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** Comma-separated list of origins (scheme://host[:port]); empty = none. */
const originList = z
  .string()
  .default('')
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== ''),
  )
  .pipe(z.array(z.url({ protocol: /^https?$/ })));

const TRUST_KEYWORDS = ['loopback', 'linklocal', 'uniquelocal'];
const ADDRESS_OR_CIDR = /^[0-9a-fA-F:.]+(\/\d{1,3})?$/;

/** TRUST_PROXY text to an Express `trust proxy` value; null when malformed. */
function parseTrustProxy(raw: string): false | number | readonly string[] | null {
  if (raw === '' || raw === 'false' || raw === '0') return false;
  if (raw === 'true') return 1;
  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    return hops >= 1 && hops <= 10 ? hops : null;
  }
  const entries = raw.split(',').map((s) => s.trim()).filter((s) => s !== '');
  const valid = entries.every((e) => TRUST_KEYWORDS.includes(e) || ADDRESS_OR_CIDR.test(e));
  return valid && entries.length > 0 ? entries : null;
}

const coreSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: int(4000, 1, 65535),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ALLOWED_ORIGINS: originList,
  /** Swagger UI + OpenAPI JSON. Unset: on outside production, off in production. */
  API_DOCS_ENABLED: z.enum(['true', 'false', '1', '0']).optional(),
  /**
   * Reverse proxies in front of the API whose X-Forwarded-For / -Proto are trusted (Express `trust proxy`).
   * Preferred: a comma list of the proxies' addresses / CIDRs (`loopback`, `linklocal`, `uniquelocal` allowed), e.g.
   * Azure `10.40.0.0/23,loopback` (the Container Apps subnet): the client is the first address outside it, however
   * many hops there are. A hop count counts only proxies that APPEND to X-Forwarded-For (the web forwarder does not):
   * compose (Caddy -> api) `1`. One too many lets a client forge its address. `false` = none, `true` = 1.
   */
  TRUST_PROXY: z
    .string()
    .trim()
    .default('false')
    .transform(parseTrustProxy)
    .refine((v) => v !== null, 'false, true, a hop count 1-10, or a comma list of IPs / CIDRs')
    .transform((v) => v ?? false),
  /** SIGTERM: seconds to finish open requests and running jobs before the process exits (Container Apps allows 30). */
  SHUTDOWN_GRACE_SECONDS: int(25, 1, 300),
  BUSINESS_TIME_ZONE: z
    .string()
    .default('Asia/Dubai')
    .refine(isValidTimeZone, 'must be an IANA time zone, e.g. Asia/Dubai'),
  /** Tests only (live contract suite): pins the business "today", YYYY-MM-DD. Refused in production. */
  FIXED_TODAY: optionalText.pipe(z.iso.date('a calendar date YYYY-MM-DD').optional()),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'must be a postgres:// or postgresql:// connection string'),
  /**
   * D68: connections of this process's Prisma pool. Connection budget of the api role (innovo_api CONNECTION LIMIT 120,
   * docs/ops/db-roles.sql), per api replica: DATABASE_POOL_MAX 20 + pg-boss JOBS_POOL_MAX 3 (+1 pg-boss listener) = 24;
   * x 2 replicas x 2 during a rollout = 96 < 120. The worker (innovo_worker, limit 40) runs DATABASE_POOL_MAX 10 +
   * JOBS_POOL_MAX 8 (+1) = 19; x 2 overlapping revisions = 38 < 40. Raise either only with these sums in view.
   */
  DATABASE_POOL_MAX: int(20, 1, 200),
  /** D68: milliseconds a request waits for a free connection; then 503 SERVICE_BUSY + Retry-After (not a hang). */
  DATABASE_POOL_WAIT_MS: int(5000, 100, 60_000),
  JOBS_SCHEMA: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/, 'lower-case SQL identifier')
    .default('pgboss'),
  /**
   * Whether pg-boss creates and migrates its schema at start (DDL). Default true outside production; false in production
   * (ADR-0019): the runtime roles have DML only and the migrate job's `pg-boss migrate` step owns the DDL.
   */
  JOBS_MIGRATE: z.enum(['true', 'false', '1', '0']).optional(),
  /**
   * D68: connections of pg-boss's own pool. Unset: 3 in the api (it only sends jobs) and 8 in the worker (it runs
   * them); see the connection budget at DATABASE_POOL_MAX.
   */
  JOBS_POOL_MAX: z.coerce.number().int().min(1).max(50).optional(),
});

const authSchema = z.object({
  SESSION_SECRET: z.string().min(32, 'must be at least 32 characters (random)'),
  SESSION_IDLE_MINUTES: int(120, 5, 24 * 60),
  /** A session ends this long after sign-in however active it is (production: at most 24). */
  SESSION_ABSOLUTE_HOURS: int(12, 1, 24 * 7),
  SESSION_COOKIE_SECURE: z.enum(['true', 'false', '1', '0']).optional(),
  ALLOWED_EMAIL_DOMAIN: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'a domain without "@", e.g. innovogroup.com')
    .default('innovogroup.com'),
  ALLOW_LOG_EDITS: bool(true),
  /** Sign-in attempts (login + change-password) one client address may make per 15 minutes, on each API replica. */
  LOGIN_RATE_LIMIT_PER_IP: int(100, 1, 10_000),
});

const storageSchema = z.object({
  STORAGE_DRIVER: z.enum(['local', 'azure-blob']).default('local'),
  STORAGE_LOCAL_PATH: z.string().min(1).default('./var/storage'),
  AZURE_STORAGE_CONNECTION_STRING: optionalText,
  AZURE_STORAGE_CONTAINER: optionalText,
  UPLOAD_MAX_MB: int(50, 1, 1024),
  /**
   * Optional malware scan of attachments (owner decision 21 Dec 2026). `none`: stored as not scanned and downloadable;
   * `clamav`: every upload is streamed to clamd (CLAMAV_HOST:CLAMAV_PORT), an infected one is refused, and only a clean
   * attachment is downloaded.
   */
  MALWARE_SCAN_DRIVER: z.enum(['none', 'clamav']).default('none'),
  CLAMAV_HOST: optionalText,
  CLAMAV_PORT: int(3310, 1, 65535),
});

const sharepointSchema = z.object({
  SHAREPOINT_ENABLED: bool(false),
  SHAREPOINT_AUTH: z.enum(['delegated', 'app']).default('delegated'),
  SHAREPOINT_TENANT_ID: optionalText,
  SHAREPOINT_CLIENT_ID: optionalText,
  SHAREPOINT_CLIENT_SECRET: optionalText,
  SHAREPOINT_SITE_URL: optionalText.pipe(z.url().optional()),
  SHAREPOINT_SD_FOLDER: optionalText,
  SHAREPOINT_MS_FOLDER: optionalText,
  /** Folder of the As Built logs (D41, ADR-0015); optional: without it As Built files arrive by manual upload only. */
  SHAREPOINT_AB_FOLDER: optionalText,
  SHAREPOINT_POLL_MINUTES: int(5, 1, 1440),
  SHAREPOINT_TOKEN_KEY: optionalText,
});

/** D68: concurrency cap of the heavy portfolio routes (KPIs, register, export, subcontractors), per process. */
const capacitySchema = z.object({
  PORTFOLIO_MAX_CONCURRENT: int(2, 1, 64),
  /** Heavy requests that may wait for a slot; more are refused at once with 503 SERVICE_BUSY + Retry-After. */
  PORTFOLIO_MAX_QUEUED: int(4, 0, 1000),
  /** Milliseconds a queued heavy request waits for a slot; then 503. Short, so a client (10 s) never times out first. */
  PORTFOLIO_QUEUE_WAIT_MS: int(5000, 100, 60_000),
  /**
   * Concurrent Excel exports per process (register and corrections, one project each, ADR-0031; each builds its workbook
   * in memory). The name is kept from when it capped the removed portfolio export.
   */
  PORTFOLIO_EXPORT_MAX_CONCURRENT: int(1, 1, 16),
});

/** Sync holds (ADR-0008 A1): thresholds in whole percent, compared with "more than". */
const syncSchema = z.object({
  SYNC_HOLD_MANY_REMOVED_PERCENT: int(20, 0, 100),
  SYNC_HOLD_TOO_MANY_SKIPPED_PERCENT: int(25, 0, 100),
});

export const envSchema = coreSchema
  .extend(authSchema.shape)
  .extend(storageSchema.shape)
  .extend(sharepointSchema.shape)
  .extend(syncSchema.shape)
  .extend(capacitySchema.shape);

export type Env = z.infer<typeof envSchema>;
