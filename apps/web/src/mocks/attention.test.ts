// @vitest-environment node
import 'fake-indexeddb/auto';
import {
  ImportAttentionSchema,
  MonthAwaitingCloseListSchema,
  type FileSummary,
} from '@innovo/contracts';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHandlers } from './handlers';
import { ADMIN_REJECTED_REASON } from './model/files';
import { createIndexedDbStore } from './store';
import { failedSyncs } from './sync/file-list';

/** D62: the app sends no e-mail; the former notices are answered to admins in the app, as the API does. */

const BASE = 'http://localhost:3000/api';
const store = createIndexedDbStore('test-attention');
const server = setupServer(...createHandlers({ store, now: () => new Date('2026-11-25T09:00:00.000Z') }));

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const get = (path: string, user: string) => fetch(`${BASE}${path}`, { headers: { 'x-mock-user': user } });

function file(id: string, projectId: string, status: FileSummary['status'], refusedReason: string | null = null): FileSummary {
  return {
    id,
    fileName: `${id}.xlsx`,
    project: { id: projectId, code: projectId, name: projectId },
    logType: 'SD',
    format: 'UNIFIED',
    origin: 'SHAREPOINT',
    uploadedBy: null,
    uploadedAt: '2026-11-01T08:00:00.000Z',
    lastModifiedAt: '2026-11-01T08:00:00.000Z',
    status,
    counts: { added: 0, changed: 0, removed: 0 },
    rowsToReview: 0,
    refusedReason,
  };
}

describe('Needs your attention (D62)', () => {
  it('lists the ended months not closed yet to admins only, newest first', async () => {
    const res = await get('/months/awaiting-close', 'u-admin');
    expect(res.status).toBe(200);
    const { items } = MonthAwaitingCloseListSchema.parse(await res.json());
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((i) => i.month >= '2026-11')).toBe(false);
    expect(items.map((i) => i.month)).toEqual([...items.map((i) => i.month)].sort().reverse());
    expect((await get('/months/awaiting-close', 'u-viewer')).status).toBe(403);
  });

  it('answers failed syncs on the Import hub', async () => {
    const res = await get('/imports/attention', 'u-admin');
    const attention = ImportAttentionSchema.parse(await res.json());
    expect(attention.failedSyncs).toBeGreaterThanOrEqual(attention.failedFiles.length);
    expect(attention.failedFiles.every((f) => f.status === 'REFUSED')).toBe(true);
  });

  it('counts a log whose newest file could not be read, not an admin Reject, and clears with a newer file', () => {
    const failed = failedSyncs([
      file('f2', 'p1', 'REFUSED', 'The file could not be read.'),
      file('f1', 'p1', 'IN_USE'),
      file('g1', 'p2', 'REFUSED', ADMIN_REJECTED_REASON),
      file('h2', 'p3', 'IN_USE'),
      file('h1', 'p3', 'REFUSED', 'The file could not be read.'),
    ]);
    expect(failed.map((f) => f.id)).toEqual(['f2']);
  });
});
