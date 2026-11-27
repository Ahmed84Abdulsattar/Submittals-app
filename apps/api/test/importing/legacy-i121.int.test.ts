import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createProject } from '../db/factories';
import { startTestDatabase, type TestDatabase } from '../db/test-database';
import { adminClient, type TestApp } from '../http/test-app';
import { startImportingApp } from './app';
import { UploadClient, type UploadReply } from './uploads';

/** The owner's real i121 old-format logs (source-data is local and gitignored: the test is skipped without them). */
const LEGACY = resolve(__dirname, '../../../../source-data/legacy');
const MS_FILE = resolve(LEGACY, 'materials/i121-Log - Material Submittal Log.xlsx');
const SD_FILE = resolve(LEGACY, 'shop-drawings/121-Log - Shop Drawings - Architectural (1).xlsx');
const present = existsSync(MS_FILE) && existsSync(SD_FILE);

async function seedTemplate(prisma: TestDatabase['prisma']): Promise<string> {
  const template = await prisma.templateVersion.create({ data: { code: 'unified-v1', name: 'T' } });
  const set = await prisma.referenceSet.create({ data: { templateVersionId: template.id, scopeKey: 'TEMPLATE' } });
  const codes = [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'REJECTED'], ['D', 'REJECTED'], ['E', 'OTHER'], ['TR', 'OTHER'], ['UR', 'UNDER_REVIEW'], ['NS', 'NOT_SUBMITTED']] as const;
  await prisma.statusCode.createMany({ data: codes.map(([code, category], seq) => ({ referenceSetId: set.id, code, description: code, category, seq })) });
  return template.id;
}

/** Analyse, then commit with what analyse proposed (the one-step import, D30). */
async function importFile(admin: UploadClient, path: string, logType: 'SD' | 'MS'): Promise<{ analysed: UploadReply; committed: UploadReply }> {
  const analysed = await admin.upload('/imports/analyse', new Uint8Array(readFileSync(path)), {}, path.split(/[\\/]/).pop());
  const committed = await admin.send('post', `/imports/${String(analysed.body['uploadId'])}/commit`, { logType, projectCode: 'i121' });
  return { analysed, committed };
}

/** Regression: the i121 Material log failed at commit (409, rolled back) on a project like the owner's. */
describe.skipIf(!present)('i121 old-format logs commit (HTTP, PostgreSQL, real files)', () => {
  let db: TestDatabase;
  let testApp: TestApp;
  let admin: UploadClient;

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
    await adminClient(testApp, db.prisma);
    admin = await UploadClient.signIn(testApp, 'admin@innovogroup.com');
  });

  it('imports the Material log on a project with a quoted name and a stale custom SD mapping', async () => {
    const project = await createProject(db.prisma, { code: 'i121', name: '"i121"', templateVersionId: await seedTemplate(db.prisma) });
    await db.prisma.mappingProfile.create({
      data: { code: 'legacy-custom-i121-sd', kind: 'LEGACY', name: 'i121 SD legacy mapping', logType: 'SD', projectCode: 'i121', definition: { mapping: { sheet: 'Nope', headerRow: 1, logType: 'SD', columns: { submittalRef: 'Ref' } } } },
    });
    const { analysed, committed } = await importFile(admin, MS_FILE, 'MS');
    expect(analysed.status, JSON.stringify(analysed.body)).toBe(200);
    expect(committed.status, JSON.stringify(committed.body)).toBe(202);
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, logType: 'MS', removedAt: null } })).toBeGreaterThan(0);

    const sd = await importFile(admin, SD_FILE, 'SD');
    expect(sd.committed.status, JSON.stringify(sd.committed.body)).toBe(202);
    expect(await db.prisma.submittalRow.count({ where: { projectId: project.id, logType: 'SD', removedAt: null } })).toBeGreaterThan(0);
  });

  it('imports again after the earlier files were imported, reviewed and deleted', async () => {
    const project = await createProject(db.prisma, { code: 'i121', name: '"i121"', templateVersionId: await seedTemplate(db.prisma) });
    for (const decision of ['ACCEPTED', 'REJECTED'] as const) {
      const ms = await importFile(admin, MS_FILE, 'MS');
      expect(ms.committed.status, JSON.stringify(ms.committed.body)).toBe(202);
      const fileId = String(ms.committed.body['fileId']);
      const decided = await admin.send('post', '/review-rows/decisions', { decision, fileId });
      expect(decided.status, JSON.stringify(decided.body)).toBe(200);
      const sd = await importFile(admin, SD_FILE, 'SD');
      expect(sd.committed.status, JSON.stringify(sd.committed.body)).toBe(202);
      const again = await importFile(admin, MS_FILE, 'MS');
      expect(again.committed.status, `${decision} re-import: ${JSON.stringify(again.committed.body)}`).toBe(202);
      for (const f of await db.prisma.sourceFile.findMany({ where: { projectId: project.id }, orderBy: { createdAt: 'desc' } })) {
        const gone = await admin.send('delete', `/files/${f.id}`);
        expect(gone.status, JSON.stringify(gone.body)).toBeLessThan(300);
      }
    }
    const last = await importFile(admin, MS_FILE, 'MS');
    expect(last.committed.status, JSON.stringify(last.committed.body)).toBe(202);
  });
});
