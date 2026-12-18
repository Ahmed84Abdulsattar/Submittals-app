import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient, TransactionRunner } from '../../src/database';
import { PrismaSignInHistory } from '../../src/modules/identity/infrastructure/prisma-sign-in-history';
import { PruneSignInHistory } from '../../src/modules/identity/application/sign-in-history';
import { PruneRunDetails } from '../../src/modules/importing/application/prune-run-details.use-case';
import { PrismaRunDetails } from '../../src/modules/importing/infrastructure/prisma-run-details';
import { FixedClock } from '../../src/platform/clock';
import { createProject, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

const NOW = new Date('2026-12-17T08:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const clock = new FixedClock(NOW);

describe('what the nightly clean-up forgets', () => {
  let db: TestDatabase;
  const runner = (prisma: PrismaClient) => ({ current: () => prisma }) as unknown as TransactionRunner;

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
});
