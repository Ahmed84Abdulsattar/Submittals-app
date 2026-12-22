import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient, TransactionRunner } from '../../src/database';
import type { StoragePort } from '../../src/modules/files';
import { PrismaKeptUploads } from '../../src/modules/importing/infrastructure/prisma-kept-uploads';
import { PrismaPendingUploads } from '../../src/modules/importing/infrastructure/prisma-pending-uploads';
import { handCopyToSweep } from '../../src/modules/importing/infrastructure/sweep-note';
import { countOf, inTransaction, type Ctx, type Query } from './rls-world';
import { startTestDatabase, type TestDatabase } from './test-database';

const OLD = new Date('2026-12-01T08:00:00.000Z');
const UPLOAD_ID = '6f1c2a54-0d1e-4b53-9a57-0a7c1d2e3f40';
const NOTES = 'SELECT count(*)::int AS n FROM upload_notes';

/**
 * ADR-0032 (amendment of 22 Dec 2026): the notes about kept upload copies move from `integration_state` (SharePoint's
 * key-value table) to `upload_notes`, owned by importing. The migration copies them and leaves the old rows, the new
 * table has the same row-level security the keys had, and importing's repositories read and write only the new table.
 */
describe('upload notes get their own table', () => {
  let db: TestDatabase;
  let app: pg.Client;
  let users: { a: string; b: string; admin: string };
  const note = (uploadedBy: string | null, storageKey: string): string => JSON.stringify({ uploadedBy, storageKey });
  const runner = (prisma: PrismaClient) => ({ current: () => prisma }) as unknown as TransactionRunner;
  const as = <T>(ctx: Ctx, work: (q: Query) => Promise<T>): Promise<T> => inTransaction(app, ctx, work);

  beforeAll(async () => {
    db = await startTestDatabase({ migrationsBefore: '20261226120000' });
    const user = (email: string, role: 'ADMIN' | 'ENGINEER') =>
      db.prisma.user.create({ data: { email, name: email, role, passwordHash: 'x' }, select: { id: true } });
    users = { a: (await user('a@innovogroup.com', 'ENGINEER')).id, b: (await user('b@innovogroup.com', 'ENGINEER')).id, admin: (await user('admin@innovogroup.com', 'ADMIN')).id };
    // The old state: three kinds of note beside the SharePoint state, which is not JSON.
    const old: ReadonlyArray<readonly [string, string]> = [
      [`legacy-upload.${UPLOAD_ID}`, JSON.stringify({ uploadId: UPLOAD_ID, uploadedBy: users.a, storageKey: 'upload:a1', createdAt: OLD.toISOString() })],
      ['legacy-upload.copy.a1', note(users.a, 'upload:a1')],
      ['legacy-upload.pruned.f1', note(null, 'upload:gone')],
      ['sharepoint.delta.SD', 'https://graph.example/delta?token=1'],
      ['sharepoint.delegated-token', 'v1:encrypted'],
    ];
    for (const [key, value] of old) {
      await db.prisma.$executeRaw`INSERT INTO integration_state (key, value, updated_at) VALUES (${key}, ${value}, ${OLD})`;
    }
    await db.applyRemainingMigrations();
    app = new pg.Client({ connectionString: db.url });
    await app.connect();
  }, 180_000);
  afterAll(async () => {
    await app?.end();
    await db?.stop();
  });

  it('copies every note with its age and nothing of the SharePoint state; the old rows stay for a rollback', async () => {
    const copied = await db.prisma.uploadNote.findMany({ orderBy: { key: 'asc' } });
    expect(copied.map((n) => n.key)).toEqual([`legacy-upload.${UPLOAD_ID}`, 'legacy-upload.copy.a1', 'legacy-upload.pruned.f1'].sort());
    expect(copied.every((n) => n.updatedAt.getTime() === OLD.getTime())).toBe(true);
    expect(JSON.parse(copied.find((n) => n.key === 'legacy-upload.copy.a1')?.value ?? '{}')).toEqual({ uploadedBy: users.a, storageKey: 'upload:a1' });
    expect(await db.prisma.integrationState.count()).toBe(5);
  });

  it('is enabled and forced for row-level security and the runtime role may read and write it, never truncate', async () => {
    const [table] = await db.prisma.$queryRaw<{ rls: boolean; forced: boolean }[]>`
      SELECT relrowsecurity AS rls, relforcerowsecurity AS forced FROM pg_class WHERE oid = 'public.upload_notes'::regclass`;
    expect(table).toEqual({ rls: true, forced: true });
    const [granted] = await db.prisma.$queryRaw<{ sel: boolean; ins: boolean; upd: boolean; del: boolean; trunc: boolean }[]>`
      SELECT has_table_privilege('innovo_app', 'upload_notes', 'SELECT') AS sel, has_table_privilege('innovo_app', 'upload_notes', 'INSERT') AS ins,
             has_table_privilege('innovo_app', 'upload_notes', 'UPDATE') AS upd, has_table_privilege('innovo_app', 'upload_notes', 'DELETE') AS del,
             has_table_privilege('innovo_app', 'upload_notes', 'TRUNCATE') AS trunc`;
    expect(granted).toEqual({ sel: true, ins: true, upd: true, del: true, trunc: false });
  });

  it('shows a note only to its uploader, an admin and the system; nothing without a context', async () => {
    await as({}, async (q) => expect(await countOf(q, NOTES)).toBe(0));
    await as({ userId: users.a, role: 'ENGINEER' }, async (q) => {
      // The analysed upload and the note of its copy; not the system's note of a deleted file.
      expect(await countOf(q, NOTES)).toBe(2);
      expect((await q("DELETE FROM upload_notes WHERE key = 'legacy-upload.pruned.f1'")).rowCount).toBe(0);
    });
    await as({ userId: users.b, role: 'ENGINEER' }, async (q) => {
      expect(await countOf(q, NOTES)).toBe(0);
      expect((await q("UPDATE upload_notes SET value = '{}' WHERE key = 'legacy-upload.copy.a1'")).rowCount).toBe(0);
      await expect(q('INSERT INTO upload_notes (key, value) VALUES ($1, $2)', ['legacy-upload.copy.x', note(users.a, 'upload:x')])).rejects.toMatchObject({ code: '42501' });
    });
    await as({ userId: users.b, role: 'ENGINEER' }, async (q) => {
      expect((await q('INSERT INTO upload_notes (key, value) VALUES ($1, $2)', ['legacy-upload.copy.b1', note(users.b, 'upload:b1')])).rowCount).toBe(1);
    });
    await as({ userId: users.admin, role: 'ADMIN' }, async (q) => expect(await countOf(q, NOTES)).toBe(3));
    await as({ role: 'SYSTEM' }, async (q) => expect((await q('DELETE FROM upload_notes')).rowCount).toBe(3));
  });

  it('keeps pending uploads and sweep notes in the new table only', async () => {
    const before = await db.prisma.integrationState.findMany({ orderBy: { key: 'asc' } });
    const pending = new PrismaPendingUploads(runner(db.prisma));
    const id = '0b9d4e7a-52c1-4f0e-8a3b-7c6d5e4f3a21';
    const now = new Date();
    const upload = { uploadId: id, projectId: null, fileName: 'log.xlsx', logType: null, uploadedBy: users.b, storageKey: 'upload:b2', createdAt: now.toISOString() };
    await pending.save(upload);
    expect(await pending.findById(id, now)).toEqual(upload);
    // An analysed upload from before the move is still found (copied), and expires by its own age.
    expect(await pending.findById(UPLOAD_ID, new Date(OLD.getTime() + 3_600_000))).toMatchObject({ storageKey: 'upload:a1' });
    expect(await pending.findById(UPLOAD_ID, now)).toBeNull();

    await handCopyToSweep(db.prisma, 'f2', 'upload:deleted');
    const kept = new PrismaKeptUploads(runner(db.prisma), { delete: () => Promise.resolve() } as unknown as StoragePort);
    const later = new Date(Date.now() + 3_600_000);
    const noted = await kept.notedBefore(later);
    expect(noted.map((n) => n.ref).sort()).toEqual(['upload:a1', 'upload:a1', 'upload:b2', 'upload:deleted', 'upload:gone']);
    expect([...(await kept.inUse(['upload:b2', 'upload:nobody'], now))]).toEqual(['upload:b2']);
    for (const n of noted) await kept.forget(n.id);
    await pending.delete(id);
    expect(await db.prisma.uploadNote.count()).toBe(0);
    // Nothing of it touched the SharePoint state: the old copies are still there, unchanged.
    expect(await db.prisma.integrationState.findMany({ orderBy: { key: 'asc' } })).toEqual(before);
  });
});
