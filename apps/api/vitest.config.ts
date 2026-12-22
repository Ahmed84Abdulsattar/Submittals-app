import { defineConfig } from 'vitest/config';

/**
 * Unit + HTTP-layer tests (no Docker). Integration tests against PostgreSQL: vitest.int.config.ts.
 * Nest DI needs legacy decorators with metadata, as in tsconfig.json and the tsdown build (ADR-0014).
 */
export default defineConfig({
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  // Booting Nest modules (first import of @nestjs/*) can exceed Vitest's 5 s default on a busy laptop.
  test: { include: ['src/**/*.test.ts', 'test/architecture/**/*.test.ts'], environment: 'node', testTimeout: 20_000 },
});
