import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/database';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * Data path of the D57 migration (issues.status text -> enum "IssueStatus") on a database in the OLD state: issues with
 * the free-text statuses users typed. Raw SQL for the old state: the generated client already knows the enum.
 */
const EXPECTED: ReadonlyArray<readonly [string, 'OPEN' | 'CLOSED' | 'REOPENED']> = [
  ['Closed', 'CLOSED'], ['CLOSED', 'CLOSED'], [' done ', 'CLOSED'], ['Resolved', 'CLOSED'], ['Complete', 'CLOSED'],
  ['completed', 'CLOSED'], ['Cancelled', 'CLOSED'],
  ['Reopened', 'REOPENED'], ['Re-opened', 'REOPENED'], ['RE-OPENED', 'REOPENED'],
  ['Open', 'OPEN'], ['In progress', 'OPEN'], ['', 'OPEN'], ['   ', 'OPEN'], ['Pending consultant', 'OPEN'],
];

async function seedOldIssues(prisma: PrismaClient): Promise<void> {
  for (const [status, expected] of EXPECTED) {
    await prisma.$executeRaw`
      INSERT INTO "issues" ("type", "title", "status", "updated_at")
      VALUES ('CONCERN', ${`${expected} <- ${JSON.stringify(status)}`}, ${status}, now())`;
  }
}

describe('D57 migration: issue status becomes OPEN | CLOSED | REOPENED', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase({ migrationsBefore: '20261124100000' });
    await seedOldIssues(db.prisma);
    await db.applyRemainingMigrations();
  }, 180_000);
  afterAll(async () => {
    await db.stop();
  });

  it('maps every old free-text value case-insensitively', async () => {
    const rows = await db.prisma.issue.findMany({ select: { title: true, status: true } });
    expect(rows).toHaveLength(EXPECTED.length);
    for (const row of rows) expect(row.title.startsWith(`${row.status} <- `)).toBe(true);
  });

  it('defaults new issues to OPEN and rejects values outside the set', async () => {
    const created = await db.prisma.issue.create({ data: { type: 'IMPACT', title: 'New' } });
    expect(created.status).toBe('OPEN');
    await expect(db.prisma.$executeRaw`
      INSERT INTO "issues" ("type", "title", "status", "updated_at") VALUES ('IMPACT', 'Bad', 'Done', now())`).rejects.toThrow();
  });

  it('keeps the (type, status) index on the enum column', async () => {
    const [index] = await db.prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT "indexdef" FROM "pg_indexes" WHERE "tablename" = 'issues' AND "indexname" = 'issues_type_status_idx'`;
    expect(index?.indexdef).toContain('(type, status)');
  });
});
