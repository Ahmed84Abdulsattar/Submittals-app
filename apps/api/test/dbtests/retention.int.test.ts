import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaClient, TransactionRunner } from '../../src/database';
import type { StoragePort } from '../../src/modules/files';
import { PruneFileHistory } from '../../src/modules/importing/application/prune-file-history.use-case';
import { SweepUploads } from '../../src/modules/importing/application/sweep-uploads.use-case';
import { PrismaFileHistory } from '../../src/modules/importing/infrastructure/prisma-file-history';
import { PrismaKeptUploads } from '../../src/modules/importing/infrastructure/prisma-kept-uploads';
import { PrismaSignInHistory } from '../../src/modules/identity/infrastructure/prisma-sign-in-history';
import { PruneSignInHistory } from '../../src/modules/identity/application/sign-in-history';
import { PruneRunDetails } from '../../src/modules/importing/application/prune-run-details.use-case';
import { PrismaRunDetails } from '../../src/modules/importing/infrastructure/prisma-run-details';
import { FixedClock } from '../../src/platform/clock';
import { createProject, createRow, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

const NOW = new Date('2026-12-17T08:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const clock = new FixedClock(NOW);

describe('what the nightly clean-up forgets', () => {
  let db: TestDatabase;
  const runner = (prisma: PrismaClient) =>
    ({ current: () => prisma, run: <T>(work: (tx: PrismaClient) => Promise<T>) => prisma.$transaction((tx) => work(tx as PrismaClient)) }) as unknown as TransactionRunner;

  beforeAll(async () => {
    db = await startTestDatabase();
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  it('sessions that ended over 30 days ago and sign-in attempts over 90 days old', async () => {
    const user = await db.prisma.user.create({ data: { email: 'u@innovogroup.com', name: 'U', role: 'ENGINEER', passwordHash: 'x' } });
    const session = (tokenHash: string, expiresAt: Date, revokedAt: Date | null = null) =>
      db.prisma.session.create({ data: { userId: user.id, tokenHash, expiresAt, revokedAt } });
    await session('expired long ago', daysAgo(31));
    await session('signed out long ago', daysAgo(-1), daysAgo(40));
    await session('expired last week', daysAgo(7));
    await session('in use', daysAgo(-1));
    for (const days of [1, 89, 91]) {
      await db.prisma.loginAttempt.create({ data: { email: user.email, userId: user.id, succeeded: false, attemptedAt: daysAgo(days) } });
    }
    const prune = new PruneSignInHistory(new PrismaSignInHistory(runner(db.prisma)), clock);
    expect(await prune.execute()).toEqual({ sessions: 2, attempts: 1 });
    expect((await db.prisma.session.findMany({ orderBy: { tokenHash: 'asc' } })).map((s) => s.tokenHash)).toEqual(['expired last week', 'in use']);
    expect(await prune.execute()).toEqual({ sessions: 0, attempts: 0 });
  });

  it('the row warnings and skipped rows of files replaced over 30 days ago, never those of the file in use', async () => {
    const project = await createProject(db.prisma);
    const run = async (name: string, status: 'ACTIVE' | 'SUPERSEDED', finishedAt: Date) => {
      const file = await createSourceFile(db.prisma, project.id, 'SD');
      await db.prisma.sourceFile.update({ where: { id: file.id }, data: { status, fileName: name } });
      const made = await db.prisma.syncRun.create({
        data: { fileId: file.id, projectId: project.id, logType: 'SD', trigger: 'UPLOAD', status: 'SUCCEEDED', finishedAt },
      });
      const row = { syncRunId: made.id, fileId: file.id, rowNumber: 9 };
      await db.prisma.rowWarning.create({ data: { ...row, projectId: project.id, logType: 'SD', code: 'DATE_ORDER', message: name } });
      await db.prisma.skippedRow.create({ data: { ...row, reason: name } });
    };
    await run('replaced long ago', 'SUPERSEDED', daysAgo(60));
    await run('replaced last week', 'SUPERSEDED', daysAgo(7));
    await run('in use since long', 'ACTIVE', daysAgo(60));
    expect(await new PruneRunDetails(new PrismaRunDetails(runner(db.prisma)), clock).execute()).toBe(2);
    const left = ['in use since long', 'replaced last week'];
    expect((await db.prisma.rowWarning.findMany()).map((w) => w.message).sort()).toEqual(left);
    expect((await db.prisma.skippedRow.findMany()).map((w) => w.reason).sort()).toEqual(left);
    expect(await db.prisma.syncRun.count()).toBe(3);
  });

  it('files replaced or refused over 90 days ago with their runs, never one that is needed; the sweep takes the copy', async () => {
    const project = await createProject(db.prisma);
    const file = async (name: string, f: { status: 'ACTIVE' | 'SUPERSEDED' | 'REJECTED'; created: number; updated: number; source?: 'LEGACY' }) => {
      const made = await db.prisma.sourceFile.create({
        data: {
          // A legacy file is always a manual legacy upload (CHECK source_files_legacy_is_upload, ADR-0011).
          projectId: project.id, logType: 'SD', origin: f.source === 'LEGACY' ? 'LEGACY_UPLOAD' : 'UPLOAD', path: name, fileName: name,
          lastModifiedAt: daysAgo(f.created),
          status: f.status, source: f.source ?? 'UNIFIED', storageKey: `upload:${name}`,
        },
      });
      await db.prisma.$executeRaw`UPDATE source_files SET created_at = ${daysAgo(f.created)}, updated_at = ${daysAgo(f.updated)} WHERE id = ${made.id}::uuid`;
      return made.id;
    };
    const run = async (fileId: string, status: 'SUCCEEDED' | 'FAILED', days: number) => {
      const made = await db.prisma.syncRun.create({
        data: { fileId, projectId: project.id, logType: 'SD', trigger: 'UPLOAD', status, startedAt: daysAgo(days), finishedAt: daysAgo(days) },
      });
      const row = { syncRunId: made.id, fileId, rowNumber: 9 };
      await db.prisma.rowWarning.create({ data: { ...row, projectId: project.id, logType: 'SD', code: 'DATE_ORDER', message: 'x' } });
      await db.prisma.skippedRow.create({ data: { ...row, reason: 'x' } });
      await db.prisma.reviewRow.create({ data: { ...row, projectId: project.id, logType: 'SD', ref: 'R', payload: {}, payloadHash: fileId } });
    };
    const ids = {
      forgotten: await file('replaced long ago', { status: 'SUPERSEDED', created: 200, updated: 150 }),
      rows: await file('rows point at it', { status: 'SUPERSEDED', created: 190, updated: 150 }),
      readAgain: await file('read again last week', { status: 'REJECTED', created: 185, updated: 150 }),
      refused: await file('refused long ago', { status: 'REJECTED', created: 180, updated: 150 }),
      legacy: await file('legacy', { status: 'SUPERSEDED', created: 175, updated: 150, source: 'LEGACY' }),
      previous: await file('previous (undo target)', { status: 'SUPERSEDED', created: 170, updated: 95 + 1 }),
      inUse: await file('in use', { status: 'ACTIVE', created: 160, updated: 95 }),
    };
    await run(ids.forgotten, 'SUCCEEDED', 200);
    await run(ids.rows, 'SUCCEEDED', 190);
    await run(ids.readAgain, 'FAILED', 7);
    await run(ids.refused, 'FAILED', 180);
    await run(ids.previous, 'SUCCEEDED', 100);
    await run(ids.inUse, 'SUCCEEDED', 95);
    await createRow(db.prisma, { projectId: project.id, sourceFileId: ids.rows, logType: 'SD' }, { ref: 'SD-001', revisionState: 'S' });

    const history = new PrismaFileHistory(runner(db.prisma));
    expect(await new PruneFileHistory(history, clock).execute()).toEqual({ deleted: 2, kept: 4 });
    const left = await db.prisma.sourceFile.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'asc' } });
    expect(left.map((f) => f.fileName)).toEqual(['rows point at it', 'read again last week', 'legacy', 'previous (undo target)', 'in use']);
    const gone = [ids.forgotten, ids.refused];
    expect(await db.prisma.syncRun.count({ where: { fileId: { in: gone } } })).toBe(0);
    expect(await db.prisma.rowWarning.count({ where: { fileId: { in: gone } } })).toBe(0);
    expect(await db.prisma.skippedRow.count({ where: { fileId: { in: gone } } })).toBe(0);
    expect(await db.prisma.reviewRow.count({ where: { fileId: { in: gone } } })).toBe(0);
    expect(await db.prisma.auditLog.count({ where: { action: 'source-file.pruned', entityId: { in: gone } } })).toBe(2);
    expect(await new PruneFileHistory(history, clock).execute()).toEqual({ deleted: 0, kept: 4 });

    // Two nights later the sweep deletes the copies no file names any more, and only those (notes dated by the test clock).
    await db.prisma.$executeRaw`UPDATE integration_state SET updated_at = ${NOW} WHERE key LIKE 'legacy-upload.pruned.%'`;
    const remove = vi.fn<(key: string) => Promise<void>>(() => Promise.resolve());
    const uploads = new PrismaKeptUploads(runner(db.prisma), { delete: remove } as unknown as StoragePort);
    const later = new FixedClock(new Date(NOW.getTime() + 3 * 86_400_000));
    expect(await new SweepUploads(uploads, later).execute()).toMatchObject({ deleted: 2 });
    expect(remove.mock.calls.map(([key]) => key).sort()).toEqual(['log-uploads/refused long ago', 'log-uploads/replaced long ago']);
  });
});
