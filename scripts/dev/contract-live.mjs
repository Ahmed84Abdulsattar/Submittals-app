#!/usr/bin/env node
// `pnpm --filter @innovo/web test:contract:live`: runs the API contract suite (apps/web/src/shared/api/contract) with the
// web app's own API client against the REAL API on a throw-away database (live-stack.mjs); the exit code is vitest's.
// Extra arguments are passed to vitest (e.g. `-t "lessons"`). Ctrl+C stops everything this script started.
import { apiPort, pnpmStatus, reportDate, withLiveStack } from './live-stack.mjs';

withLiveStack({}, ({ env, admin }) =>
  pnpmStatus(['--filter', '@innovo/web', 'exec', 'vitest', 'run', '--config', 'vitest.live.config.mjs', ...process.argv.slice(2)], {
    ...env,
    CONTRACT_API_URL: `http://127.0.0.1:${apiPort}/api`,
    CONTRACT_ADMIN_EMAIL: admin.email,
    CONTRACT_ADMIN_PASSWORD: admin.password,
    CONTRACT_REPORT_DATE: reportDate,
  }),
);
