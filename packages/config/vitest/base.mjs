import { defineConfig } from 'vitest/config';

/** Base Vitest config. Packages merge it; web/ui use the DOM variant. */
export const baseConfig = {
  test: {
    environment: 'node',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: { provider: 'v8', reporter: ['text', 'lcov'] },
  },
};

export const domConfig = {
  // tsconfig sets jsx: preserve for Next; tests need the automatic runtime transform.
  oxc: { jsx: { runtime: 'automatic' } },
  test: { ...baseConfig.test, environment: 'jsdom', globals: true },
};

export const defineBase = (overrides = {}) => defineConfig({ ...baseConfig, ...overrides });
export const defineDom = (overrides = {}) => defineConfig({ ...domConfig, ...overrides });
