// @vitest-environment node
import 'fake-indexeddb/auto';
import type { Issue } from '@innovo/contracts';
import { describe, expect, it } from 'vitest';
import { MockDb, STORAGE_VERSION } from './db';
import { createIndexedDbStore } from './store';
import type { Row } from './stored';
import { seedUsers } from './users';

const projectId = 'project-1';

const upload = (id: string): Row<'legacyUploads'> => ({
  id,
  fileName: `${id}.xlsx`,
  logType: 'SD',
  replacesFileId: null,
  createdAt: '2026-11-01T08:00:00.000Z',
});

const issue = (id: string): Issue => ({
  id,
  type: 'CONCERN',
  title: id,
  buildingCodes: [],
  status: 'OPEN',
  issuedAt: null,
  actionBy: null,
  targetDate: null,
  suggestion: null,
  letterReference: null,
  eiNo: null,
  risk: null,
  affectedActivities: null,
  originator: null,
  projectIds: [],
  submittals: [],
  category: null,
  resolution: null,
  actionsTaken: null,
  createdAt: '2026-11-01T08:00:00.000Z',
  closedAt: null,
});

/** Two tabs of the same browser: separate MockDb instances over one IndexedDB database. */
function twoTabs(name: string): [MockDb, MockDb] {
  return [new MockDb(createIndexedDbStore(name)), new MockDb(createIndexedDbStore(name))];
}

describe('MockDb with several tabs', () => {
  it("sees another tab's writes: a stale tab never wipes an import", async () => {
    const [tabA, tabB] = twoTabs('db-two-tabs');
    await expect(tabA.all(projectId, 'legacyUploads')).resolves.toEqual([]);

    await tabB.save(projectId, 'legacyUploads', [upload('A-1'), upload('A-2')]);

    const seen = await tabA.all(projectId, 'legacyUploads');
    expect(seen).toHaveLength(2);
    await tabA.save(projectId, 'legacyUploads', [...seen, upload('A-3')]);
    await expect(tabB.all(projectId, 'legacyUploads')).resolves.toHaveLength(3);
  });

  it('forgets everything on reset, also for the other tab', async () => {
    const [tabA, tabB] = twoTabs('db-reset');
    await tabB.save(projectId, 'legacyUploads', [upload('A-1')]);
    await seedUsers(tabB);
    await tabB.reset();
    await expect(tabA.all(projectId, 'legacyUploads')).resolves.toEqual([]);
    await expect(tabA.users()).resolves.toEqual([]);
  });

  it('serialises concurrent saves of one tab', async () => {
    const [tab] = twoTabs('db-concurrent');
    await Promise.all([
      tab.save(projectId, 'legacyUploads', [upload('A-1')]),
      tab.save('project-2', 'legacyUploads', [upload('B-1')]),
      tab.save(projectId, 'comments', []),
    ]);
    await expect(tab.all(projectId, 'legacyUploads')).resolves.toHaveLength(1);
    await expect(tab.all('project-2', 'legacyUploads')).resolves.toHaveLength(1);
  });
});

describe('MockDb stored data validation', () => {
  it('keeps the valid rows, drops and counts the invalid ones', async () => {
    const store = createIndexedDbStore('db-validation');
    const db = new MockDb(store);
    await store.set(`${STORAGE_VERSION}:${projectId}:legacyUploads`, [
      upload('A-1'),
      { title: 'broken' },
      upload('A-2'),
    ]);

    const rows = await db.all(projectId, 'legacyUploads');

    expect(rows.map((r) => r.id)).toEqual(['A-1', 'A-2']);
    expect(db.dropped.get(`${projectId}:legacyUploads`)).toBe(1);
  });

  it('ignores data stored under an older storage version', async () => {
    const store = createIndexedDbStore('db-old-version');
    await store.set(`v2:${projectId}:legacyUploads`, [upload('OLD')]);
    await expect(new MockDb(store).all(projectId, 'legacyUploads')).resolves.toEqual([]);
  });
});

describe('MockDb company-wide issues (D46)', () => {
  it('keeps issues under no project, shared by every tab', async () => {
    const [tabA, tabB] = twoTabs('db-issues');
    await tabA.saveIssues([issue('I-1')]);
    await expect(tabB.issues()).resolves.toHaveLength(1);
    await tabB.forget(projectId, 'legacyUploads');
    await expect(tabA.issues()).resolves.toHaveLength(1);
  });

  it('drops and counts an invalid stored issue', async () => {
    const store = createIndexedDbStore('db-issues-validation');
    await store.set(`${STORAGE_VERSION}:issues`, [issue('I-1'), { title: 'broken' }]);
    const db = new MockDb(store);
    await expect(db.issues()).resolves.toHaveLength(1);
    expect(db.dropped.get('issues')).toBe(1);
  });

  it('reads the free-text status stored before D57 like the database migration', async () => {
    const store = createIndexedDbStore('db-issues-d57');
    const old = (id: string, status: string) => ({ ...issue(id), status });
    await store.set(`${STORAGE_VERSION}:issues`, [
      old('I-1', 'In progress'),
      old('I-2', ' Done '),
      old('I-3', 'Re-opened'),
      old('I-4', 'CLOSED'),
    ]);
    const statuses = (await new MockDb(store).issues()).map((i) => i.status);
    expect(statuses).toEqual(['OPEN', 'CLOSED', 'REOPENED', 'CLOSED']);
  });
});

describe('MockDb users', () => {
  it('seeds the demo accounts once and stores only password hashes', async () => {
    const db = new MockDb(createIndexedDbStore('db-users'));
    await seedUsers(db);
    await seedUsers(db);
    const users = await db.users();
    expect(users.map((u) => u.id)).toEqual(['u-admin', 'u-tm', 'u-eng', 'u-viewer']);
    for (const user of users) {
      expect(user.passwordHash).toMatch(/^[0-9a-f]{16}:[0-9a-f]{64}$/);
      expect(JSON.stringify(user)).not.toContain('Demo-');
    }
  });
});
