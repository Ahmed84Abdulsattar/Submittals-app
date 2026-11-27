import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '../../src/database';
import { startTestDatabase, type TestDatabase } from './test-database';

/**
 * Data path of the D46 / D48 migrations (ADR-0017) on a database in the OLD state: the template set with the 8 old
 * Lists codes, a project's own set, categories pointing to both, and issues / lessons linked to a project.
 * Raw SQL for the old state: the generated client already knows the new columns.
 */
const OLD_CODES = ['GEN', 'STR', 'CIV', 'ARC', 'FAC', 'ID', 'VT', 'LAN'];

async function one(rows: Promise<{ id: string }[]>): Promise<string> {
  const [row] = await rows;
  if (row === undefined) throw new Error('INSERT returned no row');
  return row.id;
}

interface OldState {
  templateSetId: string;
  oldIds: Map<string, string>;
  templateCategoryId: string;
  projectId: string;
  projectCategoryIds: { id: string; xyz: string };
}

async function seedOldState(prisma: PrismaClient): Promise<OldState> {
  const templateVersionId = await one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "template_versions" ("code", "name") VALUES ('unified-v1', 'v1') RETURNING "id"`);
  const templateSetId = await one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "reference_sets" ("template_version_id", "scope_key") VALUES (${templateVersionId}::uuid, 'TEMPLATE') RETURNING "id"`);
  const oldIds = new Map<string, string>();
  for (const [seq, code] of OLD_CODES.entries()) {
    const id = await one(prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "disciplines" ("reference_set_id", "code", "name", "seq")
      VALUES (${templateSetId}::uuid, ${code}, ${code}, ${seq}) RETURNING "id"`);
    oldIds.set(code, id);
  }
  const groupId = await one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "category_groups" ("reference_set_id", "code", "name") VALUES (${templateSetId}::uuid, 'S', '1. Structure') RETURNING "id"`);
  const templateCategoryId = await category(prisma, templateSetId, groupId, '1.04 Concrete Works', oldIds.get('STR'));

  const projectId = await one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "projects" ("code", "name", "template_version_id", "updated_at")
    VALUES ('i901', 'Old project', ${templateVersionId}::uuid, now()) RETURNING "id"`);
  const ownSetId = await one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "reference_sets" ("template_version_id", "project_id", "scope_key")
    VALUES (${templateVersionId}::uuid, ${projectId}::uuid, ${projectId}) RETURNING "id"`);
  const ownGroupId = await one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "category_groups" ("reference_set_id", "code", "name") VALUES (${ownSetId}::uuid, 'I', '3. Fit-out') RETURNING "id"`);
  const ownDiscipline = async (code: string) => one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "disciplines" ("reference_set_id", "code", "name") VALUES (${ownSetId}::uuid, ${code}, ${code}) RETURNING "id"`);
  const id = await category(prisma, ownSetId, ownGroupId, '3.09 Joinery', await ownDiscipline(' id '));
  const xyz = await category(prisma, ownSetId, ownGroupId, '3.99 Unknown', await ownDiscipline('XYZ'));
  return { templateSetId, oldIds, templateCategoryId, projectId, projectCategoryIds: { id, xyz } };
}

async function category(prisma: PrismaClient, setId: string, groupId: string, name: string, disciplineId: string | undefined) {
  return one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "categories" ("reference_set_id", "seq_code", "name", "group_id", "default_discipline_id")
    VALUES (${setId}::uuid, ${name.slice(0, 4)}, ${name}, ${groupId}::uuid, ${disciplineId ?? null}::uuid) RETURNING "id"`);
}

async function linkIssueAndLesson(prisma: PrismaClient, projectId: string): Promise<void> {
  const authorId = await one(prisma.$queryRaw<{ id: string }[]>`
    INSERT INTO "users" ("email", "name", "role", "password_hash", "updated_at")
    VALUES ('m@example.com', 'M', 'ENGINEER', 'x', now()) RETURNING "id"`);
  await prisma.$executeRaw`
    INSERT INTO "issues" ("project_id", "type", "title", "status", "updated_at")
    VALUES (${projectId}::uuid, 'IMPACT', 'Old issue', 'Open', now())`;
  await prisma.$executeRaw`
    INSERT INTO "lessons" ("project_id", "title", "date", "description", "recommendation", "author_id", "updated_at")
    VALUES (${projectId}::uuid, 'Old lesson', '2026-10-01', 'd', 'r', ${authorId}::uuid, now())`;
}

describe('D46 / D48 migrations on existing data (ADR-0017)', () => {
  let db: TestDatabase;
  let old: OldState;

  beforeAll(async () => {
    db = await startTestDatabase({ migrationsBefore: '20261123110000' });
    old = await seedOldState(db.prisma);
    await linkIssueAndLesson(db.prisma, old.projectId);
    await db.applyRemainingMigrations();
  }, 180_000);
  afterAll(async () => {
    await db.stop();
  });

  it('renames the template codes in place, adds OT as the fallback and the variants', async () => {
    const disciplines = await db.prisma.discipline.findMany({
      where: { referenceSetId: old.templateSetId },
      orderBy: { seq: 'asc' },
      include: { variants: { orderBy: { codeKey: 'asc' } } },
    });
    expect(disciplines.map((d) => [d.code, d.name])).toEqual([
      ['GEN', 'General / Project-wide'], ['STU', 'Structural'], ['CIVIL', 'Civil & Infrastructure'],
      ['ARC', 'Architectural'], ['INT', 'Interior Design'], ['VET', 'Vertical Transportation'],
      ['LAN', 'Landscape'], ['BMU', 'Façade'], ['OT', 'Others'],
    ]);
    const byCode = new Map(disciplines.map((d) => [d.code, d]));
    expect(byCode.get('STU')?.id).toBe(old.oldIds.get('STR'));
    expect(byCode.get('BMU')?.id).toBe(old.oldIds.get('FAC'));
    expect(byCode.get('OT')?.isFallback).toBe(true);
    expect(byCode.get('VET')?.variants.map((v) => v.code)).toEqual(['VT', 'VTR']);
    expect(disciplines.flatMap((d) => d.variants)).toHaveLength(10);
  });

  it('points every category to the canonical template discipline, unknown codes to the fallback', async () => {
    const pointed = async (id: string) =>
      (await db.prisma.category.findUniqueOrThrow({ where: { id }, include: { defaultDiscipline: true } })).defaultDiscipline;
    expect((await pointed(old.templateCategoryId))?.code).toBe('STU');
    const joinery = await pointed(old.projectCategoryIds.id);
    expect([joinery?.code, joinery?.referenceSetId]).toEqual(['INT', old.templateSetId]);
    expect((await pointed(old.projectCategoryIds.xyz))?.code).toBe('OT');
    expect(await db.prisma.discipline.count({ where: { referenceSet: { projectId: old.projectId } } })).toBe(2);
  });

  it('keeps the stored project of issues and lessons, nulled when the project is deleted', async () => {
    expect(await db.prisma.issue.count({ where: { projectId: old.projectId } })).toBe(1);
    expect(await db.prisma.lesson.count({ where: { projectId: old.projectId } })).toBe(1);
    await db.prisma.referenceSet.deleteMany({ where: { projectId: old.projectId } });
    await db.prisma.project.delete({ where: { id: old.projectId } });
    expect(await db.prisma.issue.count({ where: { projectId: null } })).toBe(1);
    expect(await db.prisma.lesson.count({ where: { projectId: null } })).toBe(1);
  });
});
