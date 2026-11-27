import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseReferenceLists } from '../../src/database/seed/parse-reference-lists';
import { seedReferenceLists } from '../../src/database/seed/reference-seed';
import { createProject } from './factories';
import { startTestDatabase, type TestDatabase } from './test-database';

const referenceDir = resolve(import.meta.dirname, '../../../../docs/data/reference');
const read = (name: string): string => readFileSync(resolve(referenceDir, name), 'utf8');
const lists = () => parseReferenceLists(read('sd-lists.csv'), read('ms-lists.csv'), read('disciplines.csv'));

/** D48 canonical disciplines + variants and D46 company-wide issues / lessons on a fresh schema (ADR-0017). */
describe('disciplines, variants and company-wide issues (real PostgreSQL 16)', () => {
  let db: TestDatabase;

  beforeAll(async () => {
    db = await startTestDatabase();
  }, 120_000);
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    await db.reset();
  });

  it('seeds the 9 canonical disciplines, their variants and one fallback, idempotently', async () => {
    const first = await seedReferenceLists(db.prisma, lists());
    await seedReferenceLists(db.prisma, lists());
    const disciplines = await db.prisma.discipline.findMany({ orderBy: { seq: 'asc' }, include: { variants: true } });
    expect(disciplines.map((d) => d.code)).toEqual(['GEN', 'STU', 'CIVIL', 'ARC', 'INT', 'VET', 'LAN', 'BMU', 'OT']);
    expect(disciplines.filter((d) => d.isFallback).map((d) => d.code)).toEqual(['OT']);
    const stu = disciplines.find((d) => d.code === 'STU');
    expect(stu?.variants.map((v) => v.code).sort()).toEqual(['ST', 'STR']);
    expect(await db.prisma.disciplineVariant.count()).toBe(first.disciplineVariants);
    expect(first.disciplineVariants).toBe(10);

    const civil = await db.prisma.category.findFirst({
      where: { defaultDiscipline: { code: 'CIVIL' } },
      select: { id: true },
    });
    expect(civil).not.toBeNull();
    expect(await db.prisma.category.count({ where: { defaultDisciplineId: null } })).toBe(0);
  });

  it('keeps one code resolving to one discipline per set', async () => {
    const { referenceSetId } = await seedReferenceLists(db.prisma, lists());
    const byCode = async (code: string) =>
      db.prisma.discipline.findUniqueOrThrow({ where: { referenceSetId_code: { referenceSetId, code } } });
    const arc = await byCode('ARC');
    const add = (code: string, disciplineId = arc.id, setId = referenceSetId) =>
      db.prisma.disciplineVariant.create({ data: { referenceSetId: setId, disciplineId, code } });

    const created = await add('  arch   design ');
    expect(created.codeKey).toBe('ARCH DESIGN');
    await expect(add('st')).rejects.toThrow();
    await expect(add('Int')).rejects.toThrow();
    await expect(add('   ')).rejects.toThrow();
    await expect(db.prisma.discipline.update({ where: { id: arc.id }, data: { code: 'FAC' } })).rejects.toThrow();
    await expect(db.prisma.discipline.update({ where: { id: arc.id }, data: { isFallback: true } })).rejects.toThrow();

    const project = await createProject(db.prisma);
    const template = await db.prisma.referenceSet.findUniqueOrThrow({ where: { id: referenceSetId } });
    const other = await db.prisma.referenceSet.create({
      data: { templateVersionId: template.templateVersionId, projectId: project.id, scopeKey: project.id },
    });
    await expect(add('XYZ', arc.id, other.id)).rejects.toThrow();
  });

  it('stores issues and lessons without a project and keeps them when a project is deleted (D46)', async () => {
    const author = await db.prisma.user.create({ data: { email: 'a@example.com', name: 'A', role: 'ENGINEER', passwordHash: 'x' } });
    const project = await createProject(db.prisma);
    const issue = { type: 'CONCERN' as const, title: 'Crane access', status: 'OPEN' as const };
    const lesson = { authorId: author.id, date: new Date('2026-11-01'), description: 'd', recommendation: 'r' };

    await db.prisma.issue.create({ data: issue });
    await db.prisma.issue.create({ data: { ...issue, projectId: project.id } });
    await db.prisma.lesson.create({ data: { ...lesson, title: 'Company-wide' } });
    await db.prisma.lesson.create({ data: { ...lesson, title: 'Old project link', projectId: project.id } });

    await db.prisma.project.delete({ where: { id: project.id } });
    expect(await db.prisma.issue.count({ where: { projectId: null } })).toBe(2);
    expect(await db.prisma.lesson.count({ where: { projectId: null } })).toBe(2);
  });
});
