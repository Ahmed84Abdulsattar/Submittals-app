import type pg from 'pg';
import { upsertRegisterLog, upsertRegisterRows } from '../../src/database';
import { indexRecord } from '../dbtests/register-fixtures';
import { createProject, createRow, createSourceFile } from './factories';
import type { TestDatabase } from './test-database';

/** Fixtures of the ADR-0019 SQL-level tests: three users, two ACTIVE projects and a PENDING one, two rows each (indexed). */
export interface RlsWorld {
  readonly userA: string;
  readonly userB: string;
  readonly admin: string;
  readonly p1: string;
  readonly p2: string;
  readonly pending: string;
}

export type Query = (sql: string, values?: unknown[]) => Promise<pg.QueryResult>;
export interface Ctx {
  readonly userId?: string;
  readonly role?: string;
}

export async function seedRlsWorld(db: TestDatabase): Promise<RlsWorld> {
  const user = (email: string, role: 'ADMIN' | 'ENGINEER' | 'VIEWER') =>
    db.prisma.user.create({ data: { email, name: email, role, passwordHash: 'x' }, select: { id: true } });
  const [a, b, admin] = await Promise.all([
    user('a@innovogroup.com', 'ENGINEER'),
    user('b@innovogroup.com', 'VIEWER'),
    user('admin@innovogroup.com', 'ADMIN'),
  ]);
  const p1 = await createProject(db.prisma);
  const p2 = await createProject(db.prisma);
  const pending = await createProject(db.prisma, { status: 'PENDING' });
  await db.prisma.projectMember.createMany({
    data: [
      { projectId: p1.id, userId: a.id },
      { projectId: p2.id, userId: b.id },
      { projectId: pending.id, userId: a.id },
    ],
  });
  for (const project of [p1, p2, pending]) {
    const file = await createSourceFile(db.prisma, project.id, 'MS');
    const base = { projectId: project.id, sourceFileId: file.id, logType: 'MS' as const };
    const rows = [
      await createRow(db.prisma, base, { ref: `${project.code}-001`, status: 'A', dateSubmitted: '2026-09-01' }),
      await createRow(db.prisma, base, { ref: `${project.code}-002`, status: 'C' }),
    ];
    // The register index of the log (ADR-0029), as a sync would leave it.
    await upsertRegisterRows(db.prisma, rows.map((row) => indexRecord(row.id, project.id, { logType: 'MS' })));
    await upsertRegisterLog(db.prisma, {
      projectId: project.id, logType: 'MS', settingsHash: 's', businessDay: '2026-10-19', rulesRevision: 1, filterValues: {}, rowCount: 2,
      kpiDigest: { tally: { rows: 2 } }, digestRevision: 1,
    });
  }
  await db.prisma.auditLog.create({ data: { action: 'x', entityType: 'test', projectId: p2.id } });
  await db.prisma.$executeRawUnsafe('SELECT refresh_kpi_views()');
  return { userA: a.id, userB: b.id, admin: admin.id, p1: p1.id, p2: p2.id, pending: pending.id };
}

/** One transaction on `client` with the settings the API sets (transaction-local); always rolled back. */
export async function inTransaction<T>(client: pg.Client, ctx: Ctx, work: (q: Query) => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.user_id', $1, true), set_config('app.user_role', $2, true)", [
      ctx.userId ?? '',
      ctx.role ?? '',
    ]);
    return await work((sql, values) => client.query(sql, values));
  } finally {
    await client.query('ROLLBACK');
  }
}

export const countOf = async (q: Query, sql: string, values?: unknown[]): Promise<number> =>
  ((await q(sql, values)).rows[0] as { n: number }).n;
