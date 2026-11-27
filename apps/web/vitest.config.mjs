import { fileURLToPath } from 'node:url';
import { defineDom, domConfig } from '@innovo/config/vitest';

export default defineDom({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // 15 s: a findBy wait (5 s) plus the real 1 s retry back-off must fit when the machine is busy.
  test: { ...domConfig.test, testTimeout: 15_000, setupFiles: ['./vitest.setup.ts'] },
});
