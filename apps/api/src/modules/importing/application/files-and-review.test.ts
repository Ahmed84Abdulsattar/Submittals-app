import { UNIFIED_MS_V1 } from '@innovo/importer';
import { SAMPLE_DASHBOARDS, buildUnifiedWorkbook, msSampleRows } from '@innovo/importer/fixtures';
import { describe, expect, it } from 'vitest';
import { ADMIN, ENGINEER, buildWorld, type World } from './importing.fixture';
import { msWorkbook, upload } from './workbooks.fixture';

const HEADER = { name: 'Sample Project', code: 'x', client: 'C', consultant: 'C', mainContractor: 'C', reviewDaysRev0: 14, reviewDaysResubmission: 14 };

/** The Material sample where row 5 has neither a Planned Submission Date nor a Date Submitted (D33), plus an optional remark. */
function withMissingDate(code: string, remarks?: string, extra: { dashboard?: (typeof SAMPLE_DASHBOARDS)['MS'] } = {}): Uint8Array {
  const rows = msSampleRows().map((row, i) =>
    i === 4 ? { ...row, fields: { ...row.fields, plannedSubmissionDate: null, dateSubmitted: null, ...(remarks === undefined ? {} : { remarks }) } } : row,
  );
  return buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: { ...HEADER, code }, rows, ...extra });
}

async function importFile(w: World, bytes: Uint8Array, code: string, name: string) {
  const a = await w.analyse.execute(ADMIN, name, bytes);
  if (a.outcome !== 'READY') throw new TypeError(`expected READY, got ${a.outcome}`);
  return (await w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: code })).run;
}

describe('rows held for review (D33)', () => {
  it('a row missing its dates is held, not counted; accept counts it (flagged), reject takes it out again', async () => {
    const w = buildWorld();
    const p = w.projects.add('i600');
    const run = await importFile(w, withMissingDate('i600'), 'i600', 'a.xlsx');
    expect(run.counts.skipped).toBe(0);
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(50);
    expect(w.reviews.rows).toHaveLength(1);
    expect(w.reviews.rows[0]).toMatchObject({ decision: 'PENDING', rowNumber: 14 });
    expect(w.reviews.rows[0]?.missing).toEqual(['Planned Submission Date or Date Submitted']);
    expect((await w.attention.execute(ADMIN)).rowsToReview).toBe(1);

    const id = w.reviews.rows[0]?.id ?? '';
    await expect(w.decideReview.execute(ENGINEER, run.fileId, { ids: [id], decision: 'ACCEPTED' })).rejects.toMatchObject({ code: 'NOT_PERMITTED' });
    expect(await w.decideReview.execute(ADMIN, run.fileId, { ids: [id], decision: 'ACCEPTED' })).toEqual({ decided: 1, pending: 0 });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(51);
    const accepted = [...w.rows.rows.values()].find((r) => r.missingFields.length > 0);
    expect(accepted?.missingFields).toEqual(['Planned Submission Date or Date Submitted']);
    expect(accepted?.data.dateSubmitted).toBeNull();
    expect(w.audit.entries.at(-1)).toMatchObject({ action: 'review.accepted' });
    expect((await w.attention.execute(ADMIN)).allClear).toBe(true);

    await w.decideReview.execute(ADMIN, run.fileId, { ids: [id], decision: 'REJECTED' });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(50);
    expect(await w.decideReview.execute(ADMIN, run.fileId, { ids: null, decision: 'ACCEPTED' })).toEqual({ decided: 0, pending: 0 });
    expect(await w.decideReview.executeIds(ADMIN, [id], 'ACCEPTED')).toBe(1);
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(51);
  });

  it('a decision is kept when a newer file carries the same row unchanged, and lost when the row changed', async () => {
    const w = buildWorld();
    const p = w.projects.add('i601');
    const first = await importFile(w, withMissingDate('i601'), 'i601', 'a.xlsx');
    expect(await w.decideReview.execute(ADMIN, first.fileId, { ids: null, decision: 'ACCEPTED' })).toEqual({ decided: 1, pending: 0 });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(51);

    // Another file: one other row differs (the review row is untouched), so the new file is a real import.
    const rows = msSampleRows().map((row, i) =>
      i === 4 ? { ...row, fields: { ...row.fields, plannedSubmissionDate: null, dateSubmitted: null } } : i === 6 ? { ...row, fields: { ...row.fields, remarks: 'changed' } } : row,
    );
    const second = await importFile(w, buildUnifiedWorkbook({ profile: UNIFIED_MS_V1, header: { ...HEADER, code: 'i601' }, rows }), 'i601', 'b.xlsx');
    expect(second.fileId).not.toBe(first.fileId);
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(51);
    expect(w.reviews.rows.filter((r) => r.fileId === second.fileId)).toMatchObject([{ decision: 'ACCEPTED' }]);

    const third = await importFile(w, withMissingDate('i601', 'edited remark'), 'i601', 'c.xlsx');
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(50);
    expect(w.reviews.rows.filter((r) => r.fileId === third.fileId)).toMatchObject([{ decision: 'PENDING' }]);
  });
});

describe('the Excel Dashboard against the app (ADR-0027)', () => {
  // Without its dates row 5 has only its code (B, approved): Excel counts it, the app holds it for review.
  it('differs while a row waits for review, names the figures, and agrees once the row is accepted', async () => {
    const w = buildWorld();
    w.projects.add('i610');
    const run = await importFile(w, withMissingDate('i610', undefined, { dashboard: SAMPLE_DASHBOARDS.MS }), 'i610', 'a.xlsx');
    const check = async () => (await w.listFiles.detail(ADMIN, run.fileId)).file.dashboardCheck;
    const before = await check();
    expect(before?.result).toBe('DIFFERS');
    expect(before?.figures.find((f) => f.figure === 'total')).toEqual({ figure: 'total', excel: 40, app: 39, agrees: false });

    await w.decideReview.execute(ADMIN, run.fileId, { ids: null, decision: 'ACCEPTED' });
    expect((await check())?.result).toBe('AGREES');
  });

  it('says not saved for a workbook without the sheet', async () => {
    const w = buildWorld();
    w.projects.add('i611');
    const run = await importFile(w, withMissingDate('i611'), 'i611', 'a.xlsx');
    expect((await w.listFiles.detail(ADMIN, run.fileId)).file.dashboardCheck?.result).toBe('NOT_SAVED');
  });
});

describe('Files: undo, use again, delete (D32)', () => {
  async function twoFiles(w: World, code: string) {
    const p = w.projects.add(code);
    const one = await importFile(w, msWorkbook(code, 40), code, 'one.xlsx');
    const two = await importFile(w, msWorkbook(code), code, 'two.xlsx');
    return { p, one, two };
  }
  const statusOf = async (w: World, fileId: string) => (await w.listFiles.detail(ADMIN, fileId)).file.status;

  it('lists plain statuses and previews the exact consequence', async () => {
    const w = buildWorld();
    const { p, one, two } = await twoFiles(w, 'i610');
    expect(await statusOf(w, one.fileId)).toBe('REPLACED');
    expect(await statusOf(w, two.fileId)).toBe('IN_USE');
    expect((await w.listFiles.execute(ADMIN, { projectId: p.id, status: ['IN_USE'] })).map((f) => f.fileName)).toEqual(['two.xlsx']);
    expect(await w.preview.execute(ADMIN, two.fileId, 'undo')).toMatchObject({ allowed: true, previousFile: { fileName: 'one.xlsx' }, logBecomesEmpty: false });
    expect(await w.preview.execute(ADMIN, one.fileId, 'reuse')).toMatchObject({ allowed: true, replacedFile: { fileName: 'two.xlsx' } });
    expect(await w.preview.execute(ADMIN, one.fileId, 'undo')).toMatchObject({ allowed: false });
  });

  it('undo brings the previous file back and the undone one shows as Undone; use it again swaps them', async () => {
    const w = buildWorld();
    const { p, one, two } = await twoFiles(w, 'i611');
    expect(await w.undoFile.execute(ADMIN, two.fileId)).toEqual({ restoredFileId: one.fileId });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(40);
    expect(await statusOf(w, one.fileId)).toBe('IN_USE');
    expect(await statusOf(w, two.fileId)).toBe('UNDONE');

    expect(await w.reuse.execute(ADMIN, two.fileId)).toEqual({ replacedFileId: one.fileId });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(51);
    expect(await statusOf(w, two.fileId)).toBe('IN_USE');
    expect(await statusOf(w, one.fileId)).toBe('REPLACED');
    expect(w.audit.entries.at(-1)).toMatchObject({ action: 'import.reused' });
    await expect(w.reuse.execute(ADMIN, two.fileId)).rejects.toMatchObject({ code: 'FILE_ACTION_NOT_ALLOWED' });
    await expect(w.reuse.execute(ENGINEER, one.fileId)).rejects.toMatchObject({ code: 'NOT_PERMITTED' });
  });

  it('deleting the file in use removes its submittals and the previous file is used again', async () => {
    const w = buildWorld();
    const { p, one, two } = await twoFiles(w, 'i612');
    expect(await w.deleteFile.execute(ADMIN, two.fileId)).toMatchObject({ restoredFileId: one.fileId });
    expect(w.files.files.has(two.fileId)).toBe(false);
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(40);
    expect(await statusOf(w, one.fileId)).toBe('IN_USE');
    expect(w.audit.entries.at(-1)).toMatchObject({ action: 'source-file.deleted', detail: { restoredFileId: one.fileId } });
  });

  it('deleting the only file empties the log (said in the preview); deleting a replaced file purges its rows', async () => {
    const w = buildWorld();
    const p = w.projects.add('i613');
    const only = await importFile(w, msWorkbook('i613'), 'i613', 'only.xlsx');
    expect(await w.preview.execute(ADMIN, only.fileId, 'delete')).toMatchObject({ logBecomesEmpty: true, previousFile: null, removesSubmittals: true });
    await w.deleteFile.execute(ADMIN, only.fileId);
    expect(w.rows.rows.size).toBe(0);
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(0);

    const { one } = await twoFiles(w, 'i614');
    const before = w.rows.rows.size;
    await w.deleteFile.execute(ADMIN, one.fileId);
    expect(w.files.files.has(one.fileId)).toBe(false);
    expect(w.rows.rows.size).toBe(before);
  });
});

describe('archived projects are read-only', () => {
  it('refuses an import into an ARCHIVED project with a clear error and writes nothing', async () => {
    const w = buildWorld();
    const p = w.projects.add('i620', 'ARCHIVED');
    await expect(importFile(w, msWorkbook('i620'), 'i620', 'a.xlsx')).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
    expect(w.rows.live(p.id, 'UNIFIED')).toBe(0);
    // The commit refuses before anything is stored: no REJECTED file, no run, no "Sync failed" notice (the i121 case).
    expect(w.files.files.size).toBe(0);
    expect(w.runs.runs.size).toBe(0);
    // A sync that does reach the apply (SharePoint, a re-sync) records the real reason on its FAILED run.
    await expect(w.sync.execute(upload(msWorkbook('i620'), { projectId: p.id }))).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
    const failed = [...w.runs.runs.values()].find((r) => r.projectId === p.id && r.status === 'FAILED');
    expect(failed?.rejectReason?.message).toContain('Project i620 is archived');
  });

  it('refuses undo, use again and delete of the file in use, but still deletes a replaced file', async () => {
    const w = buildWorld();
    const p = w.projects.add('i621');
    const one = await importFile(w, msWorkbook('i621', 40), 'i621', 'one.xlsx');
    const two = await importFile(w, msWorkbook('i621'), 'i621', 'two.xlsx');
    w.projects.projects.set(p.id, { ...p, status: 'ARCHIVED' });
    await expect(w.undoFile.execute(ADMIN, two.fileId)).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
    await expect(w.reuse.execute(ADMIN, one.fileId)).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
    await expect(w.deleteFile.execute(ADMIN, two.fileId)).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
    expect(await w.preview.execute(ADMIN, two.fileId, 'undo')).toMatchObject({ allowed: false, reason: expect.stringContaining('archived') });
    await w.deleteFile.execute(ADMIN, one.fileId);
    w.projects.projects.set(p.id, { ...p, status: 'ACTIVE' });
    await w.deleteFile.execute(ADMIN, two.fileId);
  });
});

describe('guards', () => {
  it('an unknown review row id is 404 and nothing is applied', async () => {
    const w = buildWorld();
    w.projects.add('i630');
    const run = await importFile(w, withMissingDate('i630'), 'i630', 'a.xlsx');
    const calls = w.rows.applyCalls;
    await expect(w.decideReview.executeIds(ADMIN, ['no-such-row'], 'ACCEPTED')).rejects.toMatchObject({ code: 'REVIEW_ROW_NOT_FOUND' });
    const id = w.reviews.rows[0]?.id ?? '';
    await expect(w.decideReview.executeIds(ADMIN, [id, 'no-such-row'], 'ACCEPTED')).rejects.toMatchObject({ code: 'REVIEW_ROW_NOT_FOUND' });
    expect(w.rows.applyCalls).toBe(calls);
    expect(w.reviews.rows.every((r) => r.decision === 'PENDING' && r.fileId === run.fileId)).toBe(true);
  });

  it('the older project route refuses the file in use but deletes a replaced one', async () => {
    const w = buildWorld();
    const p = w.projects.add('i631');
    const one = await importFile(w, msWorkbook('i631', 40), 'i631', 'one.xlsx');
    const two = await importFile(w, msWorkbook('i631'), 'i631', 'two.xlsx');
    await expect(w.deleteFile.executeNotInUse(ADMIN, p.id, two.fileId)).rejects.toMatchObject({ code: 'FILE_NOT_DELETABLE' });
    await w.deleteFile.executeNotInUse(ADMIN, p.id, one.fileId);
    expect(w.files.files.has(one.fileId)).toBe(false);
  });
});
