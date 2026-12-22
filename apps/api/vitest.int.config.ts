import { defineConfig } from 'vitest/config';

/** Integration tests that need Docker (Testcontainers): `pnpm --filter @innovo/api test:int`. */
export default defineConfig({
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    include: ['test/**/*.int.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    // Many files run ordered tests on one database: keep the written order.
    sequence: { shuffle: false },
  },
});
