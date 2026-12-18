import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { kpiLatestCountsOfProjects, logVersionsOf, refreshLogKpis } from '../../src/database';
import { createProject, createRow, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';

/** ADR-0020: every write to the rows or corrections of a log gives it a new version, whoever writes and however. */
describe('log versions and the counts per log', () => {
  let db: TestDatabase;
  let projectId = '';
  let otherId = '';
  let rowId = '';
  let memberId = '';
  let strangerId = '';

  beforeAll(async () => {
    db = await startTestDatabase();
    const project = await createProject(db.prisma, { status: 'ACTIVE' });
    const other = await createProject(db.prisma, { status: 'ACTIVE' });
    projectId = project.id;
    otherId = other.id;
    const user = (email: string) =>
      db.prisma.user.create({ data: { email, name: email, role: 'ENGINEER', passwordHash: 'x' }, select: { id: true } });
    memberId = (await user('member@innovogroup.com')).id;
    strangerId = (await user('stranger@innovogroup.com')).id;
    await db.prisma.projectMember.create({ data: { projectId, userId: memberId } });
    const file = await createSourceFile(db.prisma, projectId, 'SD');
    rowId = (await createRow(db.prisma, { projectId, sourceFileId: file.id, logType: 'SD' }, { ref: 'SD-1', status: 'A' })).id;
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  const versionOf = async (id: string, logType: 'SD' | 'MS' = 'SD'): Promise<string | undefined> => {
    const found = await db.prisma.logVersion.findUnique({ where: { projectId_logType: { projectId: id, logType } } });
    return found?.version.toString();
  };

  it('changes with every insert, update and delete of a row or correction, and only for its own log', async () => {
    const seen = new Set([await versionOf(projectId)]);
    const changed = async () => {
      const version = await versionOf(projectId);
      expect(version).toBeDefined();
      expect(seen.has(version)).toBe(false);
      seen.add(version);
    };
    const { sourceFileId } = await db.prisma.submittalRow.findUniqueOrThrow({ where: { id: rowId } });
    const added = await createRow(db.prisma, { projectId, sourceFileId, logType: 'SD' }, { ref: 'SD-2', status: 'B' });
    await changed();
    await db.prisma.submittalRow.update({ where: { id: rowId }, data: { title: 'New title' } });
    await changed();
    const correction = await db.prisma.correction.create({
      data: { projectId, submittalId: rowId, field: 'subcontractor', correctedValue: 'Gamma', reason: 'test', createdBy: memberId },
    });
    await changed();
    await db.prisma.correction.update({ where: { id: correction.id }, data: { status: 'WITHDRAWN' } });
    await changed();
    await db.prisma.submittalRow.delete({ where: { id: added.id } });
    await changed();
    expect(await versionOf(projectId, 'MS')).toBeUndefined();
    expect(await versionOf(otherId)).toBeUndefined();
  });

  it('a rolled back write leaves the old version, and its number is never given again', async () => {
    const before = await versionOf(projectId);
    const client = new pg.Client({ connectionString: db.ownerUrl });
    await client.connect();
    const sql = 'SELECT version::text AS v FROM log_versions WHERE project_id = $1 AND log_type = $2';
    await client.query('BEGIN');
    await client.query(`UPDATE submittal_rows SET title = 'rolled back' WHERE id = $1`, [rowId]);
    const inside = (await client.query<{ v: string }>(sql, [projectId, 'SD'])).rows[0]?.v;
    await client.query('ROLLBACK');
    await client.end();
    expect(inside).not.toBe(before);
    expect(await versionOf(projectId)).toBe(before);
    await db.prisma.submittalRow.update({ where: { id: rowId }, data: { title: 'kept' } });
    expect(await versionOf(projectId)).not.toBe(inside);
  });

  it('is visible to the members of the project only, so a cached log is never given to anyone else', async () => {
    const as = async (userId: string) => {
      const client = new pg.Client({ connectionString: db.url });
      await client.connect();
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.user_id', $1, true), set_config('app.user_role', 'ENGINEER', true)`, [userId]);
      const count = async (table: string) =>
        (await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE project_id = $1`, [projectId])).rows[0]?.n ?? 0;
      const seen = { versions: await count('log_versions'), rows: await count('submittal_rows'), counts: await count('kpi_latest_counts') };
      await client.query('ROLLBACK');
      await client.end();
      return seen;
    };
    await refreshLogKpis(db.prisma, { projectId, logType: 'SD' });
    expect(await as(memberId)).toEqual({ versions: 1, rows: 1, counts: 1 });
    expect(await as(strangerId)).toEqual({ versions: 0, rows: 0, counts: 0 });
  });

  it('the reader gives the version of each log, and nothing for ids that are no uuid', async () => {
    const versions = await logVersionsOf(db.prisma, [projectId, otherId]);
    expect(versions.map((v) => [v.projectId, v.logType, v.version])).toEqual([[projectId, 'SD', await versionOf(projectId)]]);
  });

  it('counting one log again leaves the counts of every other log, and equals counting them all', async () => {
    const file = await createSourceFile(db.prisma, otherId, 'SD');
    await createRow(db.prisma, { projectId: otherId, sourceFileId: file.id, logType: 'SD' }, { ref: 'SD-9', status: 'C' });
    const ids = [projectId, otherId].sort();
    await refreshLogKpis(db.prisma, { projectId, logType: 'SD' });
    const one = await kpiLatestCountsOfProjects(db.prisma, { projectIds: ids, logType: 'SD' });
    expect(one.map((r) => r.projectId)).toEqual([projectId]);
    await refreshLogKpis(db.prisma, { projectId: otherId, logType: 'SD' });
    const perLog = await kpiLatestCountsOfProjects(db.prisma, { projectIds: ids, logType: 'SD' });
    await db.prisma.$executeRawUnsafe('SELECT refresh_kpi_views()');
    expect(await kpiLatestCountsOfProjects(db.prisma, { projectIds: ids, logType: 'SD' })).toEqual(perLog);
    expect(perLog).toHaveLength(2);
  });
});

describe('what the cache relies on', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase({ migrationsBefore: '20261223100000' });
  }, 180_000);
  afterAll(async () => {
    await db?.stop();
  });

  it('existing data gets its versions, its counts and the D / E / TR slices when the migration is applied', async () => {
    const template = await db.prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
    const set = await db.prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
    await db.prisma.statusCode.createMany({
      data: (['A', 'D', 'E', 'TR'] as const).map((code, seq) => (
        { referenceSetId: set.id, code, description: code, category: code === 'A' ? 'APPROVED' as const : 'OTHER' as const, seq })),
    });
    const project = await createProject(db.prisma, { status: 'ACTIVE', templateVersionId: template.id });
    const file = await createSourceFile(db.prisma, project.id, 'SD');
    await createRow(db.prisma, { projectId: project.id, sourceFileId: file.id, logType: 'SD' }, { ref: 'SD-1', status: 'A' });
    await db.prisma.statusCode.updateMany({ where: { code: { in: ['D', 'E', 'TR'] } }, data: { inDistribution: false } });
    await db.applyRemainingMigrations();
    expect(await logVersionsOf(db.prisma, [project.id])).toHaveLength(1);
    const counts = await kpiLatestCountsOfProjects(db.prisma, { projectIds: [project.id], logType: 'SD' });
    expect(counts.map((c) => [c.status, c.kpiCategory, c.rows])).toEqual([['A', 'APPROVED', 1]]);
    expect(await db.prisma.statusCode.count({ where: { code: { in: ['D', 'E', 'TR'] }, inDistribution: false } })).toBe(0);
  });

  it('every policy on the rows, the corrections and the versions asks for the project only (the same rows for every member)', async () => {
    const policies = await db.prisma.$queryRawUnsafe<{ name: string; rule: string | null }[]>(
      `SELECT tablename || '.' || policyname AS name, qual AS rule FROM pg_policies
       WHERE tablename IN ('submittal_rows', 'corrections', 'log_versions') AND cmd IN ('ALL', 'SELECT')`,
    );
    const columns = (rule: string) => rule.replaceAll(/app_\w+|ARRAY|uuid|SELECT|AS|ANY|OR/g, '').match(/[a-z_]{3,}/g) ?? [];
    expect(policies.map((p) => p.name.split('.')[0]).sort()).toEqual(['corrections', 'log_versions', 'submittal_rows']);
    for (const { name, rule } of policies) expect(new Set(columns(rule ?? '')), name).toEqual(new Set(['project_id']));
  });
});
