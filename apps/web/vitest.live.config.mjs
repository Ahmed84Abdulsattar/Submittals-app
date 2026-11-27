import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * The API contract suite against the REAL API (`pnpm --filter @innovo/web test:contract:live`, which starts the API on a
 * throw-away embedded PostgreSQL first: scripts/dev/contract-live.mjs). Not part of `pnpm test`.
 */
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['src/**/*.live-contract.ts'],
    // Uploads, syncs and month closes run in the real server: allow for the slow ones.
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
