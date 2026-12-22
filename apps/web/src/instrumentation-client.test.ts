// @vitest-environment node
import { config } from 'zod';
import { describe, expect, it } from 'vitest';

describe('browser start-up', () => {
  it('turns off Zod\'s eval probe, which the Content Security Policy would report on every page', async () => {
    config({ jitless: false });
    await import('./instrumentation-client');
    expect(config().jitless).toBe(true);
  });
});
