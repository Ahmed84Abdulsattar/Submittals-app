import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ReferenceListsSchema } from '@innovo/contracts';
import { UNIFIED_AB_V1, UNIFIED_MS_V1, UNIFIED_SD_V1 } from '@innovo/importer';
import { buildUnifiedWorkbook, msSampleRows, TEMPLATE_SAMPLE_LISTS } from '@innovo/importer/fixtures';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { parseReferenceLists } from '../../src/database/seed/parse-reference-lists';
import { seedReferenceLists } from '../../src/database/seed/reference-seed';
import { ReclassifyLog } from '../../src/modules/submittals/application/reclassify';
import { asSystem } from '../db/system-actor';
import { createProject, createRow, createSourceFile } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp, type TestClient } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient } from './uploads';

const referenceDir = resolve(import.meta.dirname, '../../../../docs/data/reference');
const read = (name: string): string => readFileSync(resolve(referenceDir, name), 'utf8');
const seedLists = () => parseReferenceLists(read('sd-lists.csv'), read('ms-lists.csv'), read('disciplines.csv'));
const NO_LOCATIONS = { location1: [], location2: [], location3: [] };
const HEADER = { name: 'Lists Tower', code: 'i200', client: 'C', consultant: 'K', mainContractor: 'M', reviewDaysRev0: 14, reviewDaysResubmission: 14 };

/** As the real templates: an MS Lists sheet has no Location blocks, an SD / AB Lists sheet no Material Item block. */
const msFile = (name = HEADER.name): Uint8Array =>
  buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: { ...HEADER, name }, rows: msSampleRows(), lists: { ...TEMPLATE_SAMPLE_LISTS, locations: NO_LOCATIONS } });
const sdShaped = (profile: typeof UNIFIED_SD_V1) => (): Uint8Array =>
  buildUnifiedWorkbook({ profile, header: HEADER, rows: [], lists: { ...TEMPLATE_SAMPLE_LISTS, materialItems: [] } });
const sdFile = sdShaped(UNIFIED_SD_V1);
const abFile = sdShaped(UNIFIED_AB_V1);

/**
 * D48 regression (project i200): a project of a template version WITHOUT a TEMPLATE set (every unified file says "v1",
 * the seed is "unified-v1"). Its rows resolve their discipline through the canonical set (the oldest TEMPLATE set), and
 * the SD and MS files, which share the project's reference set, never wipe each other's blocks.
 */
describe('project Lists and canonical disciplines (HTTP, PostgreSQL)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: TestClient;
  let uploader: UploadClient;

  beforeAll(async () => {
    db = await startTestDatabase();
    testApp = await startImportingApp(db.url);
  });
  afterAll(async () => {
    await testApp?.close();
    await db?.stop();
  });
  beforeEach(async () => {
    await db.reset();
    admin = await adminClient(testApp, db.prisma);
    await seedReferenceLists(db.prisma, seedLists());
    uploader = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
  });

  const reclassify = (projectId: string, logType: 'SD' | 'MS') =>
    asSystem(testApp.app.get(ReclassifyLog, { strict: false })).execute(projectId, logType);

  async function commit(bytes: Uint8Array, logType: 'SD' | 'MS' | 'AB', fileName: string): Promise<Record<string, unknown>> {
    const analysed = await uploader.upload('/imports/analyse', bytes, {}, fileName);
    expect(analysed.body, JSON.stringify(analysed.body)).toMatchObject({ outcome: 'READY', logType });
    const run = await uploader.send('post', `/imports/${String(analysed.body['uploadId'])}/commit`, { logType, projectCode: 'i200', projectName: 'Lists Tower' });
    expect(run.status, JSON.stringify(run.body)).toBe(202);
    return run.body;
  }

  const lists = async (projectId: string) =>
    ReferenceListsSchema.parse((await admin.get(`/projects/${projectId}/reference-lists`)).body);

  const msRows = (projectId: string) =>
    db.prisma.submittalRow.findMany({ where: { projectId, logType: 'MS' }, orderBy: { rowKey: 'asc' }, select: { discipline: true, warnings: true } });

  it('SD and AB files keep the MS material items, an MS file keeps the SD locations; MS rows keep canonical disciplines', async () => {
    await commit(msFile(), 'MS', 'ms.xlsx');
    const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i200' }, include: { templateVersion: true } });
    expect(project.templateVersion?.code).toBe('v1');
    expect(await db.prisma.referenceSet.count({ where: { templateVersionId: project.templateVersionId ?? '', scopeKey: 'TEMPLATE' } })).toBe(0);
    const imported = await msRows(project.id);
    expect(imported).toHaveLength(51);
    expect(imported.filter((r) => r.warnings.includes('UNKNOWN_MATERIAL_ITEM'))).toEqual([]);
    expect(new Set(imported.map((r) => r.discipline))).not.toContain('OT');
    expect(imported.map((r) => r.discipline)).toContain('STU');

    // i200: the SD file (no Material Item block) came second and wiped the items, so every MS row became OT.
    await commit(sdFile(), 'SD', 'sd.xlsx');
    const afterSd = await lists(project.id);
    expect(afterSd.materialItems.length).toBe(TEMPLATE_SAMPLE_LISTS.materialItems.length);
    expect(afterSd.locations.location2).toEqual(TEMPLATE_SAMPLE_LISTS.locations.location2);
    expect(new Set(afterSd.categories.map((c) => c.defaultDiscipline))).not.toContain('STR');
    expect(await reclassify(project.id, 'MS')).toBe(0);
    expect(await msRows(project.id)).toEqual(imported);
    // An As Built file has the same SD-shaped Lists (D41).
    await commit(abFile(), 'AB', 'ab.xlsx');
    expect((await lists(project.id)).materialItems.length).toBe(TEMPLATE_SAMPLE_LISTS.materialItems.length);
    expect(await reclassify(project.id, 'MS')).toBe(0);

    // The same MS rows again (another file: the name cell differs): the SD locations stay.
    await commit(msFile('Lists Tower (rev)'), 'MS', 'ms-again.xlsx');
    const afterMs = await lists(project.id);
    expect(afterMs.locations.location2).toEqual(TEMPLATE_SAMPLE_LISTS.locations.location2);
    expect(afterMs.materialItems.length).toBe(TEMPLATE_SAMPLE_LISTS.materialItems.length);
    expect(await reclassify(project.id, 'MS')).toBe(0);
  });

  it('a manual upload of the same bytes imports again: Lists re-stored, rows recomputed, a new version that undo reverts', async () => {
    const bytes = msFile();
    const first = await commit(bytes, 'MS', 'ms.xlsx');
    const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i200' } });
    const imported = await msRows(project.id);
    // The i200 state: the project's material items gone, every MS row stored as Others.
    await db.prisma.materialItem.deleteMany({ where: { referenceSet: { projectId: project.id } } });
    await db.prisma.submittalRow.updateMany({ where: { projectId: project.id }, data: { discipline: 'OT', warnings: ['UNKNOWN_MATERIAL_ITEM'] } });

    const second = await commit(bytes, 'MS', 'ms.xlsx');
    expect(second['id']).not.toBe(first['id']);
    expect(second['fileId']).not.toBe(first['fileId']);
    expect(await msRows(project.id)).toEqual(imported);
    expect((await lists(project.id)).materialItems.length).toBe(TEMPLATE_SAMPLE_LISTS.materialItems.length);
    const files = await db.prisma.sourceFile.findMany({ where: { projectId: project.id, logType: 'MS' }, orderBy: { createdAt: 'asc' } });
    expect(files.map((f) => [f.id, f.status])).toEqual([[first['fileId'], 'SUPERSEDED'], [second['fileId'], 'ACTIVE']]);

    const undone = await uploader.send('post', `/projects/${project.id}/sync-runs/${String(second['id'])}/undo`);
    expect(undone.status, JSON.stringify(undone.body)).toBe(200);
    expect(undone.body).toMatchObject({ restoredFileId: first['fileId'] });
    expect(await msRows(project.id)).toEqual(imported);
  });

  it("stores a file's Lists before its rows: the first sync already derives the discipline from the file's defaults", async () => {
    // Every category's Default Discipline is "la" (a variant of LAN), unlike the template set's defaults.
    const categories = TEMPLATE_SAMPLE_LISTS.categories.map((c) => ({ ...c, defaultDiscipline: 'la' }));
    const bytes = buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: HEADER, rows: msSampleRows(), lists: { ...TEMPLATE_SAMPLE_LISTS, categories, locations: NO_LOCATIONS } });
    await commit(bytes, 'MS', 'ms.xlsx');
    const project = await db.prisma.project.findFirstOrThrow({ where: { code: 'i200' } });
    expect(new Set((await msRows(project.id)).map((r) => r.discipline))).toEqual(new Set(['LAN']));
    expect(await reclassify(project.id, 'MS')).toBe(0);
  });

  it('resolves an old-format project set (own STR FAC ID VT CIV rows) through the canonical set; unknown -> OT', async () => {
    const version = await db.prisma.templateVersion.create({ data: { code: 'v1', name: 'Unified submittal logs, v1' } });
    const projectId = (await createProject(db.prisma, { templateVersionId: version.id })).id;
    const set = await db.prisma.referenceSet.create({ data: { templateVersionId: version.id, projectId, scopeKey: projectId } });
    const group = await db.prisma.categoryGroup.create({ data: { referenceSetId: set.id, code: 'S', name: '1. Structure' } });
    const old = ['STR', 'FAC', 'ID', 'VT', 'CIV'];
    for (const [seq, code] of old.entries()) {
      const discipline = await db.prisma.discipline.create({ data: { referenceSetId: set.id, code, name: code, seq } });
      const category = await db.prisma.category.create({
        data: { referenceSetId: set.id, groupId: group.id, name: `1.0${seq} ${code} works`, seqCode: `1.0${seq}`, defaultDisciplineId: discipline.id, seq },
      });
      await db.prisma.materialItem.create({ data: { referenceSetId: set.id, categoryId: category.id, name: `${code} item`, seq } });
    }
    const fileId = (await createSourceFile(db.prisma, projectId, 'MS')).id;
    for (const [i, item] of [...old.map((c) => `${c} item`), 'No such item'].entries()) {
      const { id } = await createRow(db.prisma, { projectId, sourceFileId: fileId, logType: 'MS' }, { ref: `MS-${i}`, dateSubmitted: '2026-09-01' });
      await db.prisma.submittalRow.update({ where: { id }, data: { materialItem: item, discipline: 'OT', warnings: ['UNKNOWN_MATERIAL_ITEM'] } });
    }

    expect(await reclassify(projectId, 'MS')).toBe(5);
    const rows = await db.prisma.submittalRow.findMany({ where: { projectId }, orderBy: { submittalRef: 'asc' } });
    expect(rows.map((r) => [r.materialItem, r.discipline, r.warnings])).toEqual([
      ['STR item', 'STU', []],
      ['FAC item', 'BMU', []],
      ['ID item', 'INT', []],
      ['VT item', 'VET', []],
      ['CIV item', 'CIVIL', []],
      ['No such item', 'OT', ['UNKNOWN_MATERIAL_ITEM']],
    ]);
  });
});
