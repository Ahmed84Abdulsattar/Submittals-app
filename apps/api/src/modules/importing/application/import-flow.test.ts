import { LEGACY_PROFILES, writePlainWorkbook } from '@innovo/importer';
import { buildLegacyWorkbook } from '@innovo/importer/fixtures';
import { describe, expect, it } from 'vitest';
import { ADMIN, ENGINEER, buildWorld, type World } from './importing.fixture';
import { emptySdWorkbook, msWorkbook } from './workbooks.fixture';

const serial = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

/** A material log of a project nobody wrote a profile for (recognisable headers). */
const oldMaterial = (): Uint8Array =>
  writePlainWorkbook([{
    name: 'Log',
    header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'],
    rows: [['P-1', 0, 'Paint', serial('2026-08-01'), serial('2026-08-10'), 'B'], ['P-2', 0, 'Tiles', serial('2026-08-02'), null, null]],
  }]);
const oldPartial = (): Uint8Array =>
  writePlainWorkbook([{
    name: 'Log',
    header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Outcome'],
    rows: [['P-1', 0, 'Paint', serial('2026-08-01'), serial('2026-08-10'), 'C']],
  }]);

async function ready(w: World, bytes: Uint8Array, name = 'log.xlsx', actor = ADMIN) {
  const analysis = await w.analyse.execute(actor, name, bytes);
  if (analysis.outcome !== 'READY') throw new TypeError(`expected READY, got ${analysis.outcome}`);
  return analysis;
}

describe('AnalyseUpload (D30): nothing is written, everything is detected', () => {
  it('reads a unified Material log: format, log type, project from C3/C4, counts; keeps the upload, writes nothing', async () => {
    const w = buildWorld();
    const a = await ready(w, msWorkbook('i500'));
    expect(a).toMatchObject({ format: 'UNIFIED', logType: 'MS', project: { code: 'i500', name: 'Sample Project', exists: false, projectId: null }, canCommit: true });
    expect(a.counts).toMatchObject({ rows: 40 + 11, skipped: 0, new: 51, changed: 0, unchanged: 0, removed: 0 });
    expect(w.files.files.size).toBe(0);
    expect(w.runs.runs.size).toBe(0);
    expect(w.projects.projects.size).toBe(0);
    expect(w.pending.uploads.get(a.uploadId)).toMatchObject({ format: 'UNIFIED', projectId: null, uploadedBy: ADMIN.userId });
  });

  it('knows a Shop Drawing template from the Material one, and finds an existing project case-insensitively', async () => {
    const w = buildWorld();
    const p = w.projects.add('I501');
    const a = await ready(w, emptySdWorkbook('i501'));
    expect(a).toMatchObject({ logType: 'SD', project: { exists: true, projectId: p.id } });
  });

  it('shows what would change for an existing project', async () => {
    const w = buildWorld();
    w.projects.add('i502');
    const first = await ready(w, msWorkbook('i502', 40));
    await w.commit.execute(ADMIN, first.uploadId, { logType: 'MS', projectCode: 'i502' });
    const next = await ready(w, msWorkbook('i502'));
    expect(next.counts).toMatchObject({ new: 11, unchanged: 40, removed: 0 });
  });

  it('refuses the template placeholder, for a unified file too, and keeps nothing', async () => {
    const w = buildWorld();
    const a = await w.analyse.execute(ADMIN, 'template.xlsx', msWorkbook('iXXX'));
    expect(a).toMatchObject({ outcome: 'REFUSED', code: 'PROJECT_CODE_PLACEHOLDER', logType: 'MS' });
    expect(w.pending.uploads.size).toBe(0);
    await expect(w.sync.execute({ ...uploadOf(msWorkbook('iXXX')) })).rejects.toMatchObject({ code: 'PROJECT_CODE_PLACEHOLDER' });
    expect(w.projects.projects.size).toBe(0);
  });

  it('refuses a file that is not a workbook or not a log', async () => {
    const w = buildWorld();
    expect(await w.analyse.execute(ADMIN, 'x.xlsx', new TextEncoder().encode('nope'))).toMatchObject({ outcome: 'REFUSED', code: 'NOT_XLSX' });
    const other = writePlainWorkbook([{ name: 'Sheet1', header: ['foo', 'bar'], rows: [['1', '2']] }]);
    expect(await w.analyse.execute(ADMIN, 'x.xlsx', other)).toMatchObject({ outcome: 'REFUSED', code: 'LEGACY_PROFILE_NOT_RECOGNISED' });
  });

  it('detects an old-format Material log as Material (never defaults to Shop Drawings) and takes the project code from the file name', async () => {
    const w = buildWorld();
    const a = await ready(w, oldMaterial(), 'i121 - Material Submittal Log (old).xlsx');
    expect(a).toMatchObject({ format: 'LEGACY', logType: 'MS', project: { code: 'i121', name: null, exists: false }, counts: { rows: 2 } });
    w.projects.add('i121');
    expect(await ready(w, oldMaterial(), 'MS_i121.xlsx')).toMatchObject({ project: { code: 'i121', exists: true } });
    expect(await ready(w, oldMaterial(), 'materials.xlsx')).toMatchObject({ project: { code: null, exists: false } });
  });

  it('asks for the column mapping when a required column is not recognised (log type still detected)', async () => {
    const w = buildWorld();
    const a = await w.analyse.execute(ADMIN, 'i121 old.xlsx', oldPartial());
    expect(a).toMatchObject({ outcome: 'MAPPING_REQUIRED', format: 'LEGACY', logType: 'MS', sheet: 'Log', canCommit: true, project: { code: 'i121', exists: false } });
    expect(w.pending.uploads.size).toBe(1);
    expect(w.files.files.size).toBe(0);
  });

  it('only an admin can commit an old-format file or a new project', async () => {
    const w = buildWorld();
    expect(await ready(w, oldMaterial(), 'i121.xlsx', ENGINEER)).toMatchObject({ canCommit: false });
    expect(await ready(w, msWorkbook('i503'), 'x.xlsx', ENGINEER)).toMatchObject({ canCommit: false });
    const member = w.projects.add('i504');
    w.projects.members.set('u-eng', new Set([member.id]));
    expect(await ready(w, msWorkbook('i504'), 'x.xlsx', ENGINEER)).toMatchObject({ canCommit: true });
  });

  it('recognises each of the six registered old logs: format, log type and project from the profile', async () => {
    const w = buildWorld();
    const row = { submittalRef: 'R-1', rev: 0, subcontractor: 'Sub', drawingNo: 'D-1', drawingTitle: 'Plan', title: 'Plan', materialDescription: 'Paint', dateSubmitted: '2026-08-01', dateReturned: '2026-08-20', status: 'B' } as const;
    const seen = new Set<string>();
    for (const profile of LEGACY_PROFILES) {
      const a = await w.analyse.execute(ADMIN, 'old.xlsx', buildLegacyWorkbook(profile, [row]));
      expect(a, `${profile.id} ${JSON.stringify(a)}`).toMatchObject({ outcome: 'READY', format: 'LEGACY', logType: profile.logType, project: { code: profile.project } });
      seen.add(profile.project);
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });
});

describe('CommitImport (D30)', () => {
  it('D33: an old-format row with a Ref but no Date Submitted is to review (analysis + Rows to review), a row without a Ref is skipped', async () => {
    const w = buildWorld();
    const bytes = writePlainWorkbook([{
      name: 'Log',
      header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'],
      rows: [
        ['P-1', 0, 'Paint', serial('2026-08-01'), serial('2026-08-10'), 'B'],
        ['P-2', 0, 'Tiles', null, null, null],
        [null, 0, 'Grout', serial('2026-08-03'), null, null],
      ],
    }]);
    const a = await ready(w, bytes, 'i520 old material.xlsx');
    expect(a.counts).toMatchObject({ rows: 1, skipped: 1, toReview: 1 });
    expect(a.reviewRows).toEqual([{ sheet: 'Log', row: 3, ref: 'P-2', fields: ['Date Submitted'] }]);
    expect(a.skippedRows).toMatchObject([{ row: 4, ref: null, reason: 'MISSING_MANDATORY' }]);
    const { run } = await w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: 'i520', projectName: 'Old' });
    const project = [...w.projects.projects.values()][0];
    expect(w.rows.live(project?.id ?? '', 'LEGACY')).toBe(1);
    expect(w.reviews.rows).toMatchObject([{ fileId: run.fileId, ref: 'P-2', rowNumber: 3, missing: ['Date Submitted'], decision: 'PENDING' }]);
    await w.decideReview.execute(ADMIN, run.fileId, { ids: [w.reviews.rows[0]?.id ?? ''], decision: 'ACCEPTED' });
    expect(w.rows.live(project?.id ?? '', 'LEGACY')).toBe(2);
  });

  it('reads an old log of a registered project with its position-based profile (i121 SD: drawing numbers and titles, ADR-0011 A3)', async () => {
    const w = buildWorld();
    const profile = LEGACY_PROFILES.find((p) => p.project === 'i121' && p.logType === 'SD');
    if (profile === undefined) throw new TypeError('no i121 SD profile');
    const base = { discipline: 'STR', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', status: 'C', drawingTitle: 'Plan', title: 'Plan' } as const;
    const bytes = buildLegacyWorkbook(profile, [{ ...base, submittalRef: 'LEG-1', rev: 1, drawingNo: 'D1' }, { ...base, submittalRef: 'LEG-1', rev: 1, drawingNo: 'D2', drawingTitle: 'Section' }]);
    const a = await ready(w, bytes, 'i121-legacy-sd-log.xlsx');
    expect(a).toMatchObject({ format: 'LEGACY', logType: 'SD', project: { code: 'i121' }, counts: { rows: 1 } });
    expect(a.fileWarnings.map((f) => f.code)).not.toContain('MIXED_DRAWING_STATUS');
    await w.commit.execute(ADMIN, a.uploadId, { logType: 'SD', projectCode: 'i121', projectName: 'Palm Court' });
    const [entry] = [...w.rows.rows.values()];
    expect(entry?.data.drawings?.map((d) => d.drawingNo)).toEqual(['D1', 'D2']);
    expect(entry?.data.drawings?.map((d) => d.title)).toEqual(['Plan', 'Section']);
  });

  it('creates the project (ACTIVE for an admin), applies at once, audits, and drops the stored analysis', async () => {
    const w = buildWorld();
    const a = await ready(w, msWorkbook('i510'));
    const out = await w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: 'i510', projectName: 'Tower' });
    expect(out.run).toMatchObject({ status: expect.stringMatching(/SUCCEEDED/), createdProject: true, logType: 'MS' });
    const created = [...w.projects.projects.values()][0];
    expect(created).toMatchObject({ code: 'i510', status: 'ACTIVE' });
    expect(w.rows.live(created?.id ?? '', 'UNIFIED')).toBe(51);
    expect(w.pending.uploads.size).toBe(0);
    expect(w.audit.entries.map((e) => e.action)).toContain('import.committed');
  });

  it('no hold stops the uploader (an own Import is the confirmation): a file that drops many rows is applied', async () => {
    const w = buildWorld();
    const first = await ready(w, msWorkbook('i511'));
    await w.commit.execute(ADMIN, first.uploadId, { logType: 'MS', projectCode: 'i511', projectName: 'T' });
    const smaller = await ready(w, msWorkbook('i511', 20));
    expect(smaller.counts.removed).toBe(31);
    const out = await w.commit.execute(ADMIN, smaller.uploadId, { logType: 'MS', projectCode: 'i511' });
    expect(out.run.status).not.toBe('NEEDS_CONFIRMATION');
    expect(w.rows.live([...w.projects.projects.values()][0]?.id ?? '', 'UNIFIED')).toBe(20);
  });

  it('refuses edits that contradict the file, an unknown / foreign upload, a new project for a non-admin, a missing name', async () => {
    const w = buildWorld();
    const a = await ready(w, msWorkbook('i512'));
    await expect(w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: 'i999', projectName: 'x' })).rejects.toMatchObject({ code: 'IMPORT_FILE_REJECTED', rejectionCode: 'PROJECT_CODE_MISMATCH' });
    await expect(w.commit.execute(ADMIN, a.uploadId, { logType: 'SD', projectCode: 'i512', projectName: 'x' })).rejects.toMatchObject({ code: 'IMPORT_FILE_REJECTED' });
    await expect(w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: 'iXXX', projectName: 'x' })).rejects.toMatchObject({ code: 'PROJECT_CODE_PLACEHOLDER' });
    await expect(w.commit.execute(ADMIN, 'nope', { logType: 'MS', projectCode: 'i512' })).rejects.toMatchObject({ code: 'UPLOAD_EXPIRED' });
    expect(w.projects.projects.size).toBe(0);
    const legacy = await ready(w, oldMaterial(), 'i513.xlsx');
    await expect(w.commit.execute(ENGINEER, legacy.uploadId, { logType: 'MS', projectCode: 'i513', projectName: 'x' })).rejects.toMatchObject({ code: 'UPLOAD_EXPIRED' });
    const mine = await ready(w, msWorkbook('i514'), 'x.xlsx', ENGINEER);
    await expect(w.commit.execute(ENGINEER, mine.uploadId, { logType: 'MS', projectCode: 'i514', projectName: 'x' })).rejects.toMatchObject({ code: 'NEW_PROJECT_NEEDS_ADMIN' });
    const named = writePlainWorkbook([{ name: 'Log', header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'], rows: [['P-1', 0, 'Paint', serial('2026-08-01'), null, null]] }]);
    const old = await ready(w, named, 'i515.xlsx');
    await expect(w.commit.execute(ADMIN, old.uploadId, { logType: 'MS', projectCode: 'i515' })).rejects.toMatchObject({ code: 'PROJECT_NAME_REQUIRED' });
    expect(w.projects.projects.size).toBe(0);
  });

  it('imports an old-format file for a new project and saves its detected layout; a mapping completes an unrecognised one', async () => {
    const w = buildWorld();
    const a = await ready(w, oldMaterial(), 'i516 old.xlsx');
    const out = await w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: 'i516', projectName: 'Old tower' });
    expect(out.run).toMatchObject({ source: 'LEGACY', logType: 'MS', createdProject: true });
    expect(w.mappings.saved.size).toBe(1);
    const asked = await w.analyse.execute(ADMIN, 'i517.xlsx', oldPartial());
    if (asked.outcome !== 'MAPPING_REQUIRED') throw new TypeError('expected MAPPING_REQUIRED');
    const proposed = asked.sheets[0]?.proposed ?? {};
    const done = await w.commit.execute(ADMIN, asked.uploadId, {
      logType: 'MS', projectCode: 'i517', projectName: 'Other', mapping: { sheet: 'Log', headerRow: 1, columns: { ...proposed, status: 'Outcome' } },
    });
    expect(done.run.source).toBe('LEGACY');
  });
});

describe('UndoImport and DeleteFile (D31)', () => {
  async function twoImports(w: World) {
    const p = w.projects.add('i520');
    const one = await ready(w, msWorkbook('i520', 40));
    const run1 = await w.commit.execute(ADMIN, one.uploadId, { logType: 'MS', projectCode: 'i520' });
    const two = await ready(w, msWorkbook('i520'));
    const run2 = await w.commit.execute(ADMIN, two.uploadId, { logType: 'MS', projectCode: 'i520' });
    return { p, run1: run1.run, run2: run2.run };
  }

  it('brings the previous file and its rows back, discards the undone run, and audits', async () => {
    const w = buildWorld();
    const { p, run1, run2 } = await twoImports(w);
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(51);
    const undone = await w.undo.execute(ADMIN, p.id, run2.id);
    expect(undone).toMatchObject({ run: { id: run2.id, status: 'DISCARDED' }, restoredFileId: run1.fileId });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(40);
    expect(w.files.files.get(run1.fileId)?.status).toBe('ACTIVE');
    expect(w.files.files.get(run2.fileId)?.status).not.toBe('ACTIVE');
    expect(w.audit.entries.at(-1)).toMatchObject({ action: 'import.undone', after: { restoredFileId: run1.fileId } });
    await expect(w.undo.execute(ADMIN, p.id, run2.id)).rejects.toMatchObject({ code: 'IMPORT_UNDO_NOT_POSSIBLE' });
  });

  it('with no earlier file, removes the rows of the undone file', async () => {
    const w = buildWorld();
    const p = w.projects.add('i521');
    const one = await ready(w, msWorkbook('i521'));
    const run = (await w.commit.execute(ADMIN, one.uploadId, { logType: 'MS', projectCode: 'i521' })).run;
    expect(await w.undo.execute(ADMIN, p.id, run.id)).toMatchObject({ restoredFileId: null });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(0);
  });

  it('cannot undo an older import once a newer one replaced it, and is for admins only', async () => {
    const w = buildWorld();
    const { p, run1, run2 } = await twoImports(w);
    await expect(w.undo.execute(ADMIN, p.id, run1.id)).rejects.toMatchObject({ code: 'IMPORT_UNDO_NOT_POSSIBLE' });
    await expect(w.undo.execute(ENGINEER, p.id, run2.id)).rejects.toMatchObject({ code: 'NOT_PERMITTED' });
    await expect(w.undo.execute(ADMIN, p.id, 'missing')).rejects.toMatchObject({ code: 'SYNC_RUN_NOT_FOUND' });
  });

  it('deletes a replaced file with its runs and audits; unknown files are not found, only admins delete', async () => {
    const w = buildWorld();
    const { run1 } = await twoImports(w);
    await expect(w.deleteFile.execute(ENGINEER, run1.fileId)).rejects.toMatchObject({ code: 'NOT_PERMITTED' });
    w.files.kept.add(run1.fileId);
    await expect(w.deleteFile.execute(ADMIN, run1.fileId)).rejects.toMatchObject({ code: 'FILE_NOT_DELETABLE' });
    w.files.kept.clear();
    await w.deleteFile.execute(ADMIN, run1.fileId);
    expect(w.files.files.has(run1.fileId)).toBe(false);
    expect(w.runs.runs.has(run1.id)).toBe(false);
    expect(w.audit.entries.at(-1)).toMatchObject({ action: 'source-file.deleted', entityId: run1.fileId });
    await expect(w.deleteFile.execute(ADMIN, run1.fileId)).rejects.toMatchObject({ code: 'SOURCE_FILE_NOT_FOUND' });
  });
});

function uploadOf(bytes: Uint8Array) {
  return {
    actor: ADMIN, projectId: null, fileName: 'log.xlsx', bytes, logType: null, dryRun: false, trigger: 'UPLOAD' as const,
    origin: 'UPLOAD' as const, force: false, failIfBusy: false, sharepoint: null, legacy: null,
  };
}
