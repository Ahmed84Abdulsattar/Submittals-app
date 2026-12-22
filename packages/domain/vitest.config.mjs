import { baseConfig, defineBase } from '@innovo/config/vitest';

/**
 * `pnpm test:coverage` (nightly) fails when the coverage of the business rules falls below these floors. They sit just
 * under the coverage measured on 21 Dec 2026 (statements 98.6, branches 92.3, functions 98.6, lines 99.0): raise them
 * when coverage grows, never lower them to make a run pass.
 */
export default defineBase({
  test: {
    ...baseConfig.test,
    coverage: {
      ...baseConfig.test.coverage,
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/__tests__/**'],
      thresholds: { statements: 98, branches: 91, functions: 98, lines: 98 },
    },
  },
});
