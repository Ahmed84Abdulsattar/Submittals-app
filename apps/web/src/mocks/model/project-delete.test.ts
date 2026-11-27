// @vitest-environment node
import { SyncRunSchema } from '@innovo/contracts';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { logFile } from '@/shared/api/contract/helpers';
import { MockDb } from '../db';
import { createHandlers } from '../handlers';
import type { Store } from '../store';

/** DELETE /projects/{projectId} really empties the mock storage of that project and leaves the others alone. */

const BASE = 'http://localhost:3000/api';
const data = new Map<string, unknown>();
const store: Store = {
  get: (key) => Promise.resolve(data.get(key)),
  set: (key, value) => Promise.resolve(void data.set(key, value)),
  delete: (key) => Promise.resolve(void data.delete(key)),
  clear: () => Promise.resolve(data.clear()),
};
const server = setupServer(
  ...createHandlers({ store, now: () => new Date('2026-10-19T09:00:00Z') }),
);
const admin = { 'x-mock-user': 'u-admin' };

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

async function upload(code: string): Promise<string> {
  const form = new FormData();
  form.append('file', logFile({ code }));
  const answer = await fetch(`${BASE}/source-files/upload`, {
    method: 'POST',
    body: form,
    headers: admin,
  });
  expect(answer.status).toBe(202);
  return SyncRunSchema.parse(await answer.json()).projectId ?? '';
}

const del = (projectId: string) =>
  fetch(`${BASE}/projects/${projectId}`, { method: 'DELETE', headers: admin });

const keysOf = (projectId: string): string[] =>
  [...data.keys()].filter((k) => k.includes(`:${projectId}:`));

describe('project delete (mock storage)', () => {
  it('answers 409 PROJECT_BUSY while a sync runs, then removes every record and byte of the project', async () => {
    const projectId = await upload('del-1');
    const otherId = await upload('del-2');
    const db = new MockDb(store);
    const runs = await db.all(projectId, 'runs');
    const fileKeys = (await db.all(projectId, 'files')).map((f) => `blob:file:${f.id}`);
    await db.save(
      projectId,
      'runs',
      runs.map((r) => ({ ...r, status: 'RUNNING' as const })),
    );
    const busy = await del(projectId);
    expect(busy.status).toBe(409);
    expect(await busy.json()).toMatchObject({ code: 'PROJECT_BUSY' });
    await db.save(projectId, 'runs', runs);

    expect((await del(projectId)).status).toBe(204);
    expect(keysOf(projectId)).toEqual([]);
    expect([...data.keys()].filter((k) => fileKeys.some((f) => k.endsWith(f)))).toEqual([]);
    expect((await db.projects()).map((p) => p.id)).not.toContain(projectId);
    expect(keysOf(otherId).length).toBeGreaterThan(0);
  });
});
