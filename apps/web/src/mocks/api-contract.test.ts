// @vitest-environment node
import 'fake-indexeddb/auto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll } from 'vitest';
import { describeApiContract } from '@/shared/api/contract/suite';
import type { MsSampleExpected } from '@/shared/api/contract/target';
import { createHandlers } from './handlers';
import { createIndexedDbStore } from './store';

/**
 * Runs the API contract suite against the mock handlers. To run it against the real API later, call
 * describeApiContract with its base URL and role tokens instead of starting this MSW server.
 */
const EXPECTED = fileURLToPath(
  new URL('../../../../docs/data/fixtures/ms-sample-expected.json', import.meta.url),
);
const REPORT_DATE = '2026-10-19';

const now = () => new Date(`${REPORT_DATE}T09:00:00.000Z`);
const server = setupServer(
  ...createHandlers({ store: createIndexedDbStore('test-contract'), now }),
);

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const expected = JSON.parse(await readFile(EXPECTED, 'utf8')) as MsSampleExpected;

describeApiContract('mock API', {
  baseUrl: 'http://localhost:3000/api',
  reportDate: REPORT_DATE,
  expected,
  runtimeConfig: true,
  roles: {
    admin: { 'x-mock-user': 'u-admin' },
    technicalManager: { 'x-mock-user': 'u-tm' },
    engineer: { 'x-mock-user': 'u-eng' },
    viewer: { 'x-mock-user': 'u-viewer' },
  },
});
