import { baseConfig, defineBase } from '@innovo/config/vitest';

/**
 * `pnpm test:coverage` (nightly) fails when the importer's coverage falls below these floors. They sit just under the
 * coverage measured on 21 Dec 2026 (statements 96.9, branches 87.9, functions 99.0, lines 98.4): raise them when
 * coverage grows, never lower them to make a run pass. Test fixtures and the acceptance suites are not counted.
 */
export default defineBase({
  test: {
    ...baseConfig.test,
    // Writing and reading real workbooks takes over 5 s when every test file runs at once on a small machine; as the API.
    testTimeout: 20_000,
    coverage: {
      ...baseConfig.test.coverage,
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/fixtures/**', 'src/acceptance/**'],
      thresholds: { statements: 96, branches: 87, functions: 98, lines: 97 },
    },
  },
});
