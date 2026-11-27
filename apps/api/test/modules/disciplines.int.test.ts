import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FilterOptionsSchema, KpiSummarySchema, ReferenceListsSchema } from '@innovo/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseReferenceLists } from '../../src/database/seed/parse-reference-lists';
import { seedReferenceLists } from '../../src/database/seed/reference-seed';
import { PROJECT_IMPORT_STORE, type ProjectImportStore } from '../../src/modules/projects/application';
import { FindLogsToReclassify, ReclassifyLog } from '../../src/modules/submittals/application/reclassify';
import { createProject, createRow, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, startTestApp, type TestApp, type TestClient } from '../http/test-app';
import { asSystem } from '../db/system-actor';

const referenceDir = resolve(import.meta.dirname, '../../../../docs/data/reference');
const read = (name: string): string => readFileSync(resolve(referenceDir, name), 'utf8');
const seedLists = () => parseReferenceLists(read('sd-lists.csv'), read('ms-lists.csv'), read('disciplines.csv'));
const CANONICAL = ['GEN', 'STU', 'CIVIL', 'ARC', 'INT', 'VET', 'LAN', 'BMU', 'OT'];

/** A file's Lists: its own (old) discipline table, categories whose Default Discipline is a variant, unknown or blank. */
const FILE_LISTS = {
  disciplines: [
    { code: 'STR', name: 'Structural', variants: [], fallback: false },
    { code: 'XYZ', name: 'Mystery', variants: [], fallback: false },
  ],
  categories: [
    { name: '1.04 Concrete Works', group: '1. Structure', groupCode: 'S', defaultDiscipline: 'str' },
    { name: '9.01 Odd Works', group: '9. Other', groupCode: 'O', defaultDiscipline: 'XYZ' },
    { name: '9.02 Blank Works', group: '9. Other', groupCode: 'O', defaultDiscipline: '' },
  ],
  materialItems: [],
  locations: { location1: [], location2: [], location3: [] },
  statusCodes: [],
};

/** D48 (ADR-0017 A): canonical disciplines in the reference lists, the Lists store, the reclassify backfill, filters, KPIs. */
describe('canonical disciplines (D48) against real PostgreSQL', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;
  let projectId: string;
  let fileId: string;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startTestApp(db.url);
  }, 180_000);
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    admin = await adminClient(testApp, db.prisma);
    const { templateVersionId } = await seedReferenceLists(db.prisma, seedLists());
    projectId = (await createProject(db.prisma, { templateVersionId })).id;
    fileId = (await createSourceFile(db.prisma, projectId, 'SD')).id;
    const store = asSystem(testApp.app.get<ProjectImportStore>(PROJECT_IMPORT_STORE, { strict: false }));
    await store.applyImported(projectId, { header: null, lists: FILE_LISTS, templateVersion: null, at: null });
  });

  /** An SD row as an older sync stored it: category input plus a stale computed discipline and warnings. */
  async function oldRow(ref: string, category: string | null, discipline: string | null, warnings: string[] = []) {
    const { id } = await createRow(db.prisma, { projectId, sourceFileId: fileId, logType: 'SD' }, { ref, dateSubmitted: '2026-09-01' });
    await db.prisma.submittalRow.update({ where: { id }, data: { category, discipline, warnings } });
    return id;
  }

  it('serves the 9 canonical disciplines of the template set with variants and fallback, not the file table', async () => {
    const reply = await admin.get(`/projects/${projectId}/reference-lists`);
    expect(reply.status).toBe(200);
    const lists = ReferenceListsSchema.parse(reply.body);
    expect(lists.disciplines.map((d) => d.code)).toEqual(CANONICAL);
    expect(lists.disciplines.filter((d) => d.fallback).map((d) => d.code)).toEqual(['OT']);
    expect(lists.disciplines.find((d) => d.code === 'STU')).toMatchObject({ name: 'Structural' });
    expect([...(lists.disciplines.find((d) => d.code === 'STU')?.variants ?? [])].sort()).toEqual(['ST', 'STR']);
    // Stored Lists: a variant resolves to its canonical discipline, an unknown code to Others, a blank stays blank.
    const defaults = new Map(lists.categories.map((c) => [c.name, c.defaultDiscipline]));
    expect(defaults.get('1.04 Concrete Works')).toBe('STU');
    expect(defaults.get('9.01 Odd Works')).toBe('OT');
    expect(defaults.get('9.02 Blank Works')).toBe('');
    const ownSet = await db.prisma.referenceSet.findFirstOrThrow({ where: { projectId } });
    expect(await db.prisma.discipline.count({ where: { referenceSetId: ownSet.id } })).toBe(0);
  });

  it('reclassifies stored rows once (variant -> canonical, unknown -> Others), idempotently, inputs untouched', async () => {
    const stu = await oldRow('SD-1', '1.04 Concrete Works', 'STR', ['INVALID_DATE']);
    const unknown = await oldRow('SD-2', 'No such category', '?', ['UNKNOWN_CATEGORY']);
    const blank = await oldRow('SD-3', '9.02 Blank Works', null);
    const find = asSystem(testApp.app.get(FindLogsToReclassify, { strict: false }));
    const reclassify = asSystem(testApp.app.get(ReclassifyLog, { strict: false }));
    expect(await find.execute()).toEqual([{ projectId, logType: 'SD' }]);

    expect(await reclassify.execute(projectId, 'SD')).toBe(3);
    const rows = await db.prisma.submittalRow.findMany({ where: { projectId }, orderBy: { submittalRef: 'asc' } });
    expect(rows.map((r) => [r.id, r.discipline, r.warnings])).toEqual([
      [stu, 'STU', ['INVALID_DATE']],
      [unknown, 'OT', ['UNKNOWN_CATEGORY']],
      [blank, 'OT', []],
    ]);
    expect(rows.map((r) => r.category)).toEqual(['1.04 Concrete Works', 'No such category', '9.02 Blank Works']);
    expect(await reclassify.execute(projectId, 'SD')).toBe(0);
    expect(await find.execute()).toEqual([]);
  });

  it('filters and KPIs carry canonical codes only; the discipline breakdown lists the 9 in order, Others included', async () => {
    await oldRow('SD-1', '1.04 Concrete Works', 'STR');
    await oldRow('SD-2', 'No such category', '?');
    await asSystem(testApp.app.get(ReclassifyLog, { strict: false })).execute(projectId, 'SD');

    const options = FilterOptionsSchema.parse((await admin.get(`/projects/${projectId}/filter-options`)).body);
    expect(options.disciplines).toEqual(['OT', 'STU']);
    const kpis = await admin.get(`/projects/${projectId}/kpis`);
    expect(kpis.status).toBe(200);
    const bars = KpiSummarySchema.parse(kpis.body).byDiscipline;
    expect(bars.map((b) => b.label)).toEqual(CANONICAL);
    expect(bars.filter((b) => b.total > 0).map((b) => [b.label, b.total])).toEqual([
      ['STU', 1],
      ['OT', 1],
    ]);
  });
});
