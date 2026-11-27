import { configure } from '@testing-library/react';

// Component tests run in parallel with the other packages' suites; the 1 s default of findBy/waitFor is too tight under load.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no layout engine; the v2 charts measure their card with a ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;
