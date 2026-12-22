import 'reflect-metadata';
import type { Clock } from '../../src/platform/clock';
import { loadConfig } from '../../src/platform/config';
import { GRAPH_FETCH } from '../../src/modules/integrations/sharepoint/infrastructure/default-fetch';
import { TestClient, type TestApp } from '../http/test-app';
import { bootAppModule } from '../support/boot-app';

/**
 * The report date of the acceptance fixtures (docs/data/fixtures) is 2026-10-19 and date-dependent rules need it, but
 * sessions expire against the real time, so only the business date is pinned.
 */
export const REPORT_DATE_CLOCK: Clock = { now: () => new Date(), today: () => '2026-10-19' };

/**
 * Like `startTestApp`, with the business date pinned to 2026-10-19 and optional extra environment (e.g. the upload limit,
 * `SYNC_HOLD_*`). Jobs run in memory; SharePoint is off unless the environment turns it on.
 */
export async function startImportingApp(
  databaseUrl: string,
  env: Record<string, string> = {},
  graphFetch?: typeof fetch,
): Promise<TestApp> {
  const config = loadConfig({
    DATABASE_URL: databaseUrl,
    SESSION_SECRET: 'a-very-long-random-session-secret-0123456789',
    // A whole test file signs in from one address; the limit itself is tested in common/http (D58).
    LOGIN_RATE_LIMIT_PER_IP: '10000',
    LOG_LEVEL: process.env['IMPORTING_TEST_LOG_LEVEL'] ?? 'silent',
    API_DOCS_ENABLED: 'false',
    ...env,
  });
  const app = await bootAppModule(config, {
    clock: REPORT_DATE_CLOCK,
    ...(graphFetch === undefined ? {} : { configure: (builder) => builder.overrideProvider(GRAPH_FETCH).useValue(graphFetch) }),
  });
  const server = app.getHttpServer() as ReturnType<typeof app.getHttpServer>;
  return { app, client: () => new TestClient(server), close: () => app.close() };
}
