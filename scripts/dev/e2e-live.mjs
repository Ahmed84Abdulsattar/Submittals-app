#!/usr/bin/env node
// `pnpm test:e2e`: the browser checks (e2e/, playwright.config.ts) on the REAL app: web, API, worker and PostgreSQL, all on
// a throw-away database (live-stack.mjs). Builds the web app unless E2E_SKIP_BUILD=1 (it was just built).
// Extra arguments are passed to Playwright (e.g. `-g "register"`). Ctrl+C stops everything this script started.
import { apiPort, pnpm, pnpmStatus, startNode, waitFor, withLiveStack } from './live-stack.mjs';

const webPort = Number.parseInt(process.env.E2E_WEB_PORT ?? '3100', 10);
const webUrl = `http://localhost:${webPort}`;

withLiveStack({ ALLOWED_ORIGINS: webUrl }, async ({ env, admin }) => {
  const webEnv = { ...env, NODE_ENV: 'production', PORT: String(webPort), API_PROXY_TARGET: `http://127.0.0.1:${apiPort}` };
  if (process.env.E2E_SKIP_BUILD !== '1') pnpm(['--filter', '@innovo/web', 'build'], webEnv);
  startNode('apps/web', ['node_modules/next/dist/bin/next', 'start', '-p', String(webPort)], webEnv);
  await waitFor(`${webUrl}/healthz`);
  return pnpmStatus(['exec', 'playwright', 'test', ...process.argv.slice(2)], {
    ...env,
    E2E_BASE_URL: webUrl,
    E2E_ADMIN_EMAIL: admin.email,
    E2E_ADMIN_PASSWORD: admin.password,
  });
});
