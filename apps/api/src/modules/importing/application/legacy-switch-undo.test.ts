import { describe, expect, it } from 'vitest';
import { consequenceOf } from '../http/files.presenter';
import { ADMIN, buildWorld, type World } from './importing.fixture';
import { legacyMsWorkbook, msWorkbook, upload } from './workbooks.fixture';

/** ADR-0011 A4: what a held switch says before it is confirmed, and undoing it afterwards. */

async function heldSwitch(w: World) {
  const legacy = legacyMsWorkbook();
  const project = w.projects.add(legacy.projectCode);
  const old = await w.sync.execute(
    upload(legacy.bytes, { projectId: project.id, fileName: 'old.xlsx', origin: 'LEGACY_UPLOAD', legacy: { profileId: legacy.profileId, replacesFileId: null, mapping: null } }),
  );
  const held = await w.sync.execute(upload(msWorkbook(legacy.projectCode), { projectId: project.id, fileName: 'new.xlsx' }));
  return { project, legacy, oldFile: old.run.fileId, newFile: held.run.fileId, runId: held.run.id };
}

async function switched(w: World) {
  const s = await heldSwitch(w);
  await w.decide.confirm(ADMIN, s.project.id, s.runId);
  return s;
}

const statusOf = (w: World, id: string) => w.files.files.get(id)?.status;

describe('a held first file of an old-format log', () => {
  it('says how many submittals it brings and how many old-format ones are put aside (never 0, 0, 0)', async () => {
    const w = buildWorld();
    const { newFile, runId } = await heldSwitch(w);
    const view = (await w.attention.execute(ADMIN)).waitingFiles.find((f) => f.id === newFile);
    expect(view).toMatchObject({ status: 'WAITING', waitingRunId: runId, submittals: { added: 51, changed: 0, removed: 0 } });
    expect(view?.waiting).toMatchObject({ rows: 51, submittals: 40, oldFormat: { rows: 2, submittals: 2 }, holds: [{ code: 'LEGACY_SWITCH' }] });
  });

  it('a run held before the submittals were counted still knows its rows', async () => {
    const w = buildWorld();
    const { newFile, runId } = await heldSwitch(w);
    const run = w.runs.runs.get(runId);
    if (run === undefined) throw new TypeError('the held run is missing');
    const { submittals, oldFormatSubmittals, ...counts } = run.counts;
    expect([submittals, oldFormatSubmittals]).toEqual([40, 2]);
    w.runs.runs.set(runId, { ...run, counts });
    const detail = await w.listFiles.detail(ADMIN, newFile);
    expect(detail.file.waiting).toMatchObject({ rows: 51, submittals: null, oldFormat: { rows: 2, submittals: null } });
  });
});

describe('undoing the switch to the current template (ADR-0011 A4)', () => {
  it('brings exactly the old-format rows and file back, takes the new rows out, and audits both', async () => {
    const w = buildWorld();
    const { project, oldFile, newFile } = await switched(w);
    const preview = await w.preview.execute(ADMIN, newFile, 'undo');
    expect(preview).toMatchObject({ allowed: true, logBecomesEmpty: false, previousFile: { id: oldFile, fileName: 'old.xlsx' }, oldFormat: { submittals: 2, files: 1 } });
    expect(consequenceOf(preview)).toContain('The old-format log old.xlsx will be used again, with its 2 submittals.');

    expect(await w.undoFile.execute(ADMIN, newFile)).toEqual({ restoredFileId: oldFile });
    expect(w.rows.live(project.id, 'LEGACY')).toBe(2);
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(0);
    expect([statusOf(w, oldFile), statusOf(w, newFile)]).toEqual(['ACTIVE', 'REJECTED']);
    expect(w.audit.entries.slice(-2)).toMatchObject([
      { action: 'legacy.restored', actorId: ADMIN.userId, detail: { logType: 'MS', legacyRowsRestored: 2, files: 'old.xlsx' } },
      { action: 'import.undone', detail: { fileName: 'new.xlsx', restoredFileId: oldFile } },
    ]);
  });

  it('old-format uploads are open again, and using the undone file again puts the old log aside once more', async () => {
    const w = buildWorld();
    const { project, oldFile, newFile } = await switched(w);
    await w.undoFile.execute(ADMIN, newFile);
    const preview = await w.preview.execute(ADMIN, newFile, 'reuse');
    expect(preview).toMatchObject({ allowed: true, replacedFile: { id: oldFile }, oldFormat: { submittals: 2 } });
    expect(consequenceOf(preview)).toContain('old.xlsx with its 2 submittals is put aside again');

    expect(await w.reuse.execute(ADMIN, newFile)).toEqual({ replacedFileId: oldFile });
    expect(w.rows.live(project.id, 'LEGACY')).toBe(0);
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
    expect([statusOf(w, oldFile), statusOf(w, newFile)]).toEqual(['SUPERSEDED', 'ACTIVE']);
    expect(w.audit.entries.slice(-2).map((e) => e.action)).toEqual(['import.reused', 'legacy.switched']);
    expect(await w.undoFile.execute(ADMIN, newFile)).toEqual({ restoredFileId: oldFile });
    expect(w.rows.live(project.id, 'LEGACY')).toBe(2);
  });

  it('an undo of a later file goes back to the earlier current-template file, not to the old log', async () => {
    const w = buildWorld();
    const { project, legacy, newFile } = await switched(w);
    const later = await w.sync.execute(upload(msWorkbook(legacy.projectCode, 50), { projectId: project.id, fileName: 'later.xlsx' }));
    expect(await w.undoFile.execute(ADMIN, later.run.fileId)).toEqual({ restoredFileId: newFile });
    expect(w.rows.live(project.id, 'LEGACY')).toBe(0);
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
  });

  it('deleting the file in use brings the old log back too, and says so first', async () => {
    const w = buildWorld();
    const { project, oldFile, newFile } = await switched(w);
    const preview = await w.preview.execute(ADMIN, newFile, 'delete');
    expect(preview).toMatchObject({ logBecomesEmpty: false, oldFormat: { submittals: 2, files: 1 } });
    expect(await w.deleteFile.execute(ADMIN, newFile)).toEqual({ restoredFileId: oldFile, submittalsDeleted: 51 });
    expect(w.rows.live(project.id, 'LEGACY')).toBe(2);
    expect(statusOf(w, oldFile)).toBe('ACTIVE');
  });

  it('a failure leaves everything as it was', async () => {
    const w = buildWorld();
    const { project, oldFile, newFile } = await switched(w);
    w.rows.restoreLegacy = () => Promise.reject(new TypeError('database down'));
    await expect(w.undoFile.execute(ADMIN, newFile)).rejects.toThrow('database down');
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
    expect([statusOf(w, oldFile), statusOf(w, newFile)]).toEqual(['SUPERSEDED', 'ACTIVE']);
  });
});
