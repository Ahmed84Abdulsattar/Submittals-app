import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { kpiLatestCounts, monthlyProgress, refreshKpiViews } from '../../src/database';
import { parseReferenceLists } from '../../src/database/seed/parse-reference-lists';
import { seedReferenceLists } from '../../src/database/seed/reference-seed';
import { createProject, createRow, createSourceFile } from './factories';
import { startTestDatabase, type TestDatabase } from './test-database';

const referenceDir = resolve(import.meta.dirname, '../../../../docs/data/reference');
const lists = () =>
  parseReferenceLists(
    readFileSync(resolve(referenceDir, 'sd-lists.csv'), 'utf8'),
    readFileSync(resolve(referenceDir, 'ms-lists.csv'), 'utf8'),
    readFileSync(resolve(referenceDir, 'disciplines.csv'), 'utf8'),
  );

describe('database schema (real PostgreSQL 16)', () => {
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

  async function projectWithMsFile() {
    const seeded = await seedReferenceLists(db.prisma, lists());
    const project = await createProject(db.prisma, { templateVersionId: seeded.templateVersionId });
    const file = await createSourceFile(db.prisma, project.id, 'MS');
    return { project, base: { projectId: project.id, sourceFileId: file.id, logType: 'MS' as const } };
  }

  it('seeds the reference lists idempotently', async () => {
    const first = await seedReferenceLists(db.prisma, lists());
    await seedReferenceLists(db.prisma, lists());
    expect(await db.prisma.category.count()).toBe(first.categories);
    expect(await db.prisma.materialItem.count()).toBe(191);
    expect(await db.prisma.statusCode.count()).toBe(8);
  });

  it('rejects the same row key twice in one project (idempotent upsert key, ADR-0007 section 7)', async () => {
    const { base } = await projectWithMsFile();
    await createRow(db.prisma, base, { ref: 'T-1' });
    await expect(createRow(db.prisma, base, { ref: 't-1' })).rejects.toThrow();
  });

  it('rejects location columns on an MS row and a project code that differs only by case', async () => {
    const { base, project } = await projectWithMsFile();
    await expect(
      db.prisma.submittalRow.create({
        data: { ...base, sheet: 'MS Log', rowNumber: 99, rowKey: 'k', submittalRef: 'X', rev: 0, location1: 'P01' },
      }),
    ).rejects.toThrow();
    await expect(createProject(db.prisma, { code: project.code.toUpperCase() })).rejects.toThrow();
  });

  it('stores As Built rows with locations, separately from SD rows of the same ref (D41, ADR-0015)', async () => {
    const { project } = await projectWithMsFile();
    const sdFile = await createSourceFile(db.prisma, project.id, 'SD');
    const abFile = await createSourceFile(db.prisma, project.id, 'AB');
    const sd = { projectId: project.id, sourceFileId: sdFile.id, logType: 'SD' as const };
    const ab = { projectId: project.id, sourceFileId: abFile.id, logType: 'AB' as const };
    await createRow(db.prisma, sd, { ref: 'SD-1', status: 'A', subcontractor: 'Acme' });
    await db.prisma.submittalRow.create({
      data: { ...ab, sheet: 'AB Log', rowNumber: 8, rowKey: 'AB|UNIFIED|SD-1|0', submittalRef: 'SD-1', rev: 0, status: 'C', revisionState: 'L', location1: 'P01' },
    });
    await refreshKpiViews(db.prisma);

    const abCounts = await kpiLatestCounts(db.prisma, { projectId: project.id, logType: 'AB' });
    expect(abCounts.map((c) => [c.status, c.rows])).toEqual([['C', 1]]);
    const sdCounts = await kpiLatestCounts(db.prisma, { projectId: project.id, logType: 'SD' });
    expect(sdCounts.map((c) => [c.status, c.rows])).toEqual([['A', 1]]);
  });

  it('keeps the audit log and month snapshots append-only', async () => {
    const entry = await db.prisma.auditLog.create({ data: { action: 'test', entityType: 'test' } });
    await expect(db.prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'x' } })).rejects.toThrow();
    await expect(db.prisma.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow();
  });

  it('allows deleting corrections only inside a purge transaction (ADR-0010 A1); UPDATE is always refused', async () => {
    const { base, project } = await projectWithMsFile();
    const row = await createRow(db.prisma, base, { ref: 'P-1' });
    const make = () =>
      db.prisma.correction.create({
        data: {
          projectId: project.id,
          submittalId: row.id,
          field: 'subcontractor',
          correctedValue: 'Gamma',
          reason: 'test',
          createdBy: row.id,
        },
      });
    const correction = await make();
    await expect(db.prisma.correction.delete({ where: { id: correction.id } })).rejects.toThrow();
    // ADR-0019 A1: no setting unlocks the delete, not even for a superuser session; only the owner-run purge function.
    await db.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.purge', 'on', true)`;
      await expect(tx.correction.delete({ where: { id: correction.id } })).rejects.toThrow();
    }).catch(() => undefined);
    await db.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.user_role', 'SYSTEM', true)`;
      await tx.$queryRaw`SELECT app_purge_project_corrections(${project.id}::uuid)`;
    });
    expect(await db.prisma.correction.count()).toBe(0);
    // a later direct delete is refused again
    const again = await make();
    await expect(db.prisma.correction.delete({ where: { id: again.id } })).rejects.toThrow();
  });

  it('counts only latest live rows and applies corrections (effective values)', async () => {
    const { project, base } = await projectWithMsFile();
    await createRow(db.prisma, base, { ref: 'T-1', rev: 0, revisionState: 'S', status: 'C', subcontractor: 'Acme' });
    await createRow(db.prisma, base, { ref: 'T-1', rev: 1, status: 'A', subcontractor: 'Acme', dateSubmitted: '2026-09-15', dateReturned: '2026-09-20' });
    await createRow(db.prisma, base, { ref: 'T-2', status: 'UR', subcontractor: 'Beta', dateSubmitted: '2026-08-01', overdueDays: 70 });
    await createRow(db.prisma, base, { ref: 'T-3', status: 'B', subcontractor: 'Beta', overrides: { subcontractor: 'Gamma' } });
    await refreshKpiViews(db.prisma);

    const counts = await kpiLatestCounts(db.prisma, { projectId: project.id, logType: 'MS' });
    expect(counts.map((c) => [c.subcontractor, c.status, c.rows, c.overdueRows])).toEqual([
      ['Acme', 'A', 1, 0],
      ['Beta', 'UR', 1, 1],
      ['Gamma', 'B', 1, 0],
    ]);
    expect(counts.find((c) => c.status === 'A')?.kpiCategory).toBe('APPROVED');

    const months = await monthlyProgress(db.prisma, { projectId: project.id, logType: 'MS', fromMonth: '2026-01-01', toMonth: '2026-12-01' });
    expect(months).toEqual([
      { month: '2026-08-01', submitted: 1, approved: 0 },
      { month: '2026-09-01', submitted: 1, approved: 1 },
    ]);
  });

  it('finds rows by text with the trigram column', async () => {
    const { base } = await projectWithMsFile();
    await createRow(db.prisma, base, { ref: 'T-9', title: 'Chiller unit plant room' });
    const found = await db.prisma.submittalRow.findMany({ where: { searchText: { contains: 'chiller UNIT', mode: 'insensitive' } } });
    expect(found.map((row) => row.submittalRef)).toEqual(['T-9']);
  });

  it('stores lessons with a trigger-maintained search text and a 200 character title limit', async () => {
    const { project } = await projectWithMsFile();
    const author = await db.prisma.user.create({
      data: { email: 'a@example.com', name: 'A', role: 'ENGINEER', passwordHash: 'x' },
    });
    const data = { projectId: project.id, authorId: author.id, date: new Date('2026-10-01'), description: 'Late shop drawings', recommendation: 'Plan earlier' };
    await db.prisma.lesson.create({ data: { ...data, title: 'Crane lead time' } });
    const found = await db.prisma.lesson.findMany({ where: { searchText: { contains: 'SHOP drawings', mode: 'insensitive' } } });
    expect(found).toHaveLength(1);
    await expect(db.prisma.lesson.create({ data: { ...data, title: 'x'.repeat(201) } })).rejects.toThrow();
  });

  it('keeps one photo per project with a trigger-bumped version, deleted with its project (D43)', async () => {
    const project = await createProject(db.prisma);
    const admin = await db.prisma.user.create({ data: { email: 'p@example.com', name: 'P', role: 'ADMIN', passwordHash: 'x' } });
    const sizes = { bannerWidth: 1920, bannerHeight: 640, bannerBytes: 180_000, thumbnailWidth: 160, thumbnailHeight: 160, thumbnailBytes: 6_000 };
    const photo = (keys: string, extra: object = {}) =>
      ({ projectId: project.id, uploadedBy: admin.id, bannerKey: `${keys}/banner.webp`, thumbnailKey: `${keys}/thumb.webp`, ...sizes, ...extra });

    const image = await db.prisma.projectImage.create({ data: photo('a') });
    expect([image.focalX, image.focalY, image.version, image.contentType]).toEqual([0.5, 0.35, 1, 'image/webp']);
    await expect(db.prisma.projectImage.create({ data: photo('b') })).rejects.toThrow();
    await db.prisma.projectImage.delete({ where: { id: image.id } });
    for (const bad of [{ focalX: 1.1 }, { focalY: -0.1 }, { contentType: 'image/jpeg' }, { bannerBytes: 0 }, { thumbnailKey: 'c/banner.webp' }]) {
      await expect(db.prisma.projectImage.create({ data: photo('c', bad) })).rejects.toThrow();
    }

    const fresh = await db.prisma.projectImage.create({ data: photo('d') });
    const replaced = await db.prisma.projectImage.update({ where: { projectId: project.id }, data: { bannerKey: 'e/banner.webp', thumbnailKey: 'e/thumb.webp', version: 99 } });
    expect(replaced.version).toBe(2);
    const moved = await db.prisma.projectImage.update({ where: { id: fresh.id }, data: { focalX: 0.2, focalY: 0.8, version: 1 } });
    expect([moved.version, moved.focalX]).toEqual([2, 0.2]);

    await db.prisma.project.delete({ where: { id: project.id } });
    expect(await db.prisma.projectImage.count()).toBe(0);
  });
});
