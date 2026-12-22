/** Settings of the production smoke suite, read from the environment (never committed; GitHub environment secrets in CI). */
export interface SmokeEnv {
  readonly baseUrl: string;
  readonly email: string;
  readonly password: string;
  /** Optional: the code of the smoke project; when set, the smoke user's only project must be this one. */
  readonly projectCode: string | null;
}

const value = (name: string): string | null => {
  const raw = process.env[name]?.trim();
  return raw === undefined || raw === '' ? null : raw;
};

const REQUIRED = ['SMOKE_BASE_URL', 'SMOKE_USER_EMAIL', 'SMOKE_USER_PASSWORD'] as const;

/**
 * Null when the suite should be skipped: none of the three settings is given (a plain `pnpm test:e2e`). When some are
 * given and others are empty it throws, so a deploy whose smoke step runs with half its settings fails instead of
 * reporting green with every test skipped.
 */
export function smokeEnv(): SmokeEnv | null {
  const missing = REQUIRED.filter((name) => value(name) === null);
  if (missing.length === REQUIRED.length) return null;
  if (missing.length > 0) throw new Error(`The production smoke is configured partly: ${missing.join(', ')} is empty.`);
  const baseUrl = value('SMOKE_BASE_URL');
  const email = value('SMOKE_USER_EMAIL');
  const password = value('SMOKE_USER_PASSWORD');
  if (baseUrl === null || email === null || password === null) return null;
  return { baseUrl: baseUrl.replace(/\/+$/, ''), email, password, projectCode: value('SMOKE_PROJECT_CODE') };
}

/**
 * Paths reached through the web origin (Next forwards /api/* in live mode). `web` is the Next container's own check.
 * Readiness `/api/ready` is the Azure readiness probe too. `me` = the signed-in caller.
 */
export const HEALTH_PATHS = {
  web: '/healthz',
  live: '/api/health',
  ready: '/api/ready',
  me: '/api/me',
  projects: '/api/projects',
} as const;
