import { configure } from '@testing-library/react';
import { setDefaultTimeZone } from '@innovo/ui';

// Component tests run in parallel with the other packages' suites; the 1 s default of findBy/waitFor is too tight under load.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no layout engine; the v2 charts measure their card with a ResizeObserver.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

// The app shows every time in the business time zone of GET /app-config (Asia/Dubai); the tests see the same times.
setDefaultTimeZone('Asia/Dubai');
