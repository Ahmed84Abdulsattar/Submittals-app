import { writePlainWorkbook } from '@innovo/importer';
import { abSyntheticRows, buildAbSyntheticWorkbook } from '@innovo/importer/fixtures';
import { describe, expect, it } from 'vitest';
import { ADMIN, buildWorld, type World } from './importing.fixture';
import { msWorkbook } from './workbooks.fixture';

/** The synthetic As Built log (17 rows: 15 imported, 2 held for review) with a chosen Project Code and sheet name. */
const abWorkbook = (projectCode: string, rows?: number, sheetName?: string): Uint8Array =>
  buildAbSyntheticWorkbook({ projectCode, ...(sheetName === undefined ? {} : { sheetName }), ...(rows === undefined ? {} : { rows }) });

const liveOf = (w: World, projectId: string, logType: 'SD' | 'MS' | 'AB'): number =>
  [...w.rows.rows.values()].filter((r) => r.projectId === projectId && r.logType === logType && !r.retired && r.removedAt === null).length;

async function readyAb(w: World, bytes: Uint8Array, name = 'log.xlsx') {
  const a = await w.analyse.execute(ADMIN, name, bytes);
  if (a.outcome !== 'READY') throw new TypeError(`expected READY, got ${a.outcome}`);
  return a;
}

describe('As Built logs end to end (D41): analyse, commit, files, undo', () => {
  it('analyse detects the AB template from its sheet (any accepted name), never from the file name', async () => {
    const w = buildWorld();
    const a = await readyAb(w, abWorkbook('i700', undefined, 'As-Built Log'), 'i700 SD Log.xlsx');
    expect(a).toMatchObject({ format: 'UNIFIED', logType: 'AB', project: { code: 'i700', exists: false }, canCommit: true });
    expect(a.counts).toMatchObject({ rows: 15, new: 15 });
    expect(a.sheets.find((s) => s.used)?.name).toBe('As-Built Log');
    expect(a.reviewRows.map((r) => [r.sheet, r.row])).toEqual([['As-Built Log', 25], ['As-Built Log', 26]]);
  });

  it('commit stores AB rows apart from the project SD / MS rows; one AB file per project', async () => {
    const w = buildWorld();
    const p = w.projects.add('i701');
    const ms = await readyAb(w, msWorkbook('i701'));
    await w.commit.execute(ADMIN, ms.uploadId, { logType: 'MS', projectCode: 'i701' });
    const ab = await readyAb(w, abWorkbook('i701'));
    const { run } = await w.commit.execute(ADMIN, ab.uploadId, { logType: 'AB', projectCode: 'i701' });
    expect(run).toMatchObject({ logType: 'AB', status: 'SUCCEEDED' });
    expect(liveOf(w, p.id, 'AB')).toBe(15);
    expect(liveOf(w, p.id, 'MS')).toBe(51);
    const inUse = await w.listFiles.execute(ADMIN, { projectId: p.id, status: ['IN_USE'] });
    expect(inUse.map((f) => f.logType).sort()).toEqual(['AB', 'MS']);
    expect(await w.listFiles.execute(ADMIN, { projectId: p.id, logType: 'AB' })).toHaveLength(1);
  });

  it('a second AB file replaces the first; undo brings the first back', async () => {
    const w = buildWorld();
    const p = w.projects.add('i702');
    const first = await readyAb(w, abWorkbook('i702', 10), 'one.xlsx');
    const one = await w.commit.execute(ADMIN, first.uploadId, { logType: 'AB', projectCode: 'i702' });
    const second = await readyAb(w, abWorkbook('i702'), 'two.xlsx');
    expect(second.counts).toMatchObject({ new: 5, unchanged: 10, removed: 0 });
    const two = await w.commit.execute(ADMIN, second.uploadId, { logType: 'AB', projectCode: 'i702' });
    expect(liveOf(w, p.id, 'AB')).toBe(15);
    expect(await w.undoFile.execute(ADMIN, two.run.fileId)).toEqual({ restoredFileId: one.run.fileId });
    expect(liveOf(w, p.id, 'AB')).toBe(10);
    expect((await w.listFiles.detail(ADMIN, two.run.fileId)).file.status).toBe('UNDONE');
  });

  it('an AB file confirmed as another log type, or an SD / MS file confirmed as AB, is refused and nothing is stored', async () => {
    const w = buildWorld();
    w.projects.add('i703');
    const ab = await readyAb(w, abWorkbook('i703'));
    await expect(w.commit.execute(ADMIN, ab.uploadId, { logType: 'SD', projectCode: 'i703' })).rejects.toMatchObject({ code: 'IMPORT_FILE_REJECTED', rejectionCode: 'SHEET_NOT_FOUND' });
    const ms = await readyAb(w, msWorkbook('i703'));
    await expect(w.commit.execute(ADMIN, ms.uploadId, { logType: 'AB', projectCode: 'i703' })).rejects.toMatchObject({ code: 'IMPORT_FILE_REJECTED' });
    expect(w.files.files.size).toBe(0);
  });

  it('an old-format log is never read as As Built: refused before a project is created', async () => {
    const w = buildWorld();
    const old = writePlainWorkbook([{
      name: 'Log',
      header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'],
      rows: [['P-1', 0, 'Paint', 46000, 46010, 'B']],
    }]);
    const a = await readyAb(w, old, 'i704 As Built.xlsx');
    expect(a).toMatchObject({ format: 'LEGACY', logType: 'MS' });
    await expect(w.commit.execute(ADMIN, a.uploadId, { logType: 'AB', projectCode: 'i704', projectName: 'Old' })).rejects.toMatchObject({
      code: 'LEGACY_AS_BUILT', name: 'LegacyAsBuiltNotSupportedError',
    });
    expect(w.projects.projects.size).toBe(0);
    expect(w.files.files.size).toBe(0);
  });

  it('the fixture keeps the plan: 17 rows written', () => {
    expect(abSyntheticRows('i705')).toHaveLength(17);
  });
});
