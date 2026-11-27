import { defineDom, domConfig } from '@innovo/config/vitest';

export default defineDom({
  test: { ...domConfig.test, setupFiles: ['./src/test/setup.ts'] },
});
