import { Logger } from '@nestjs/common';
import { MAX_IMPORT_BYTES } from '@innovo/importer';
import { describe, expect, it, vi } from 'vitest';
import { failedSyncEntries, unmatchedEntries } from './attention-summary.use-case';
import { ADMIN, ENGINEER, buildWorld } from './importing.fixture';
import { NOT_A_WORKBOOK, emptySdWorkbook, msWorkbook, upload } from './workbooks.fixture';

describe('TriggerSync: re-read the active file', () => {
  it('re-applies the kept copy as a MANUAL run that reports every row as unchanged', async () => {
    const w = buildWorld();
    const project = w.projects.add('i200');
    await w.sync.execute(upload(msWorkbook('i200'), { projectId: project.id }));
    const run = await w.trigger.execute(ADMIN, project.id, 'MS');
    expect(run).toMatchObject({ trigger: 'MANUAL', status: 'SUCCEEDED' });
    expect(run.counts).toMatchObject({ new: 0, changed: 0, removed: 0, unchanged: 51 });
    expect([...w.files.files.values()].filter((f) => f.status === 'ACTIVE')).toHaveLength(1);
  });

  it('refuses when nothing is active (409) or a sync is already running (SYNC_IN_PROGRESS)', async () => {
    const w = buildWorld();
    const project = w.projects.add('i200');
    await expect(w.trigger.execute(ADMIN, project.id, null)).rejects.toMatchObject({ code: 'NO_SOURCE_FILE' });
    await w.sync.execute(upload(msWorkbook('i200'), { projectId: project.id }));
    w.lock.busy = true;
    await expect(w.trigger.execute(ADMIN, project.id, null)).rejects.toMatchObject({ code: 'SYNC_IN_PROGRESS' });
    expect([...w.runs.runs.values()].filter((r) => r.status === 'FAILED')).toHaveLength(0);
  });
});

describe('SyncSharePointFile: one SharePoint version', () => {
  const version = (eTag: string) => ({
    sourceFileRef: 'sp:item-1',
    logType: 'MS' as const,
    eTag,
    fileName: 'i200 MS.xlsx',
    folderPath: 'Submittals/Materials',
    lastModifiedAt: '2026-10-18T07:30:00.000Z',
    sizeBytes: 40_000,
  });

  it('reads the file as the system, starts an ACTIVE project, shows SharePoint last-saved time, and skips a version already read', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('applied');
    const [project] = [...w.projects.projects.values()];
    expect(project).toMatchObject({ code: 'i200', status: 'ACTIVE' });
    const [file] = [...w.files.files.values()];
    expect(file).toMatchObject({
      origin: 'SHAREPOINT',
      sharepointItemId: 'item-1',
      eTag: '"e1"',
      path: 'Submittals/Materials/i200 MS.xlsx',
      createdBy: null,
      status: 'ACTIVE',
    });
    expect(file?.lastModifiedAt.toISOString()).toBe('2026-10-18T07:30:00.000Z');
    expect([...w.runs.runs.values()][0]).toMatchObject({ trigger: 'SCHEDULE' });
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('already-read');
    expect(w.runs.runs.size).toBe(1);
  });

  it('a new eTag with the same content is read but changes nothing; changed content is applied as changes', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e1"'));
    expect(await w.sharePointFile.execute(version('"e2"'))).toBe('applied');
    const second = [...w.runs.runs.values()].at(-1);
    expect(second?.status).toBe('SUCCEEDED');
    w.sharepoint.set('item-1', msWorkbook('i200', 45));
    await w.sharePointFile.execute(version('"e3"'));
    expect([...w.runs.runs.values()].at(-1)?.counts.removed).toBe(6);
  });

  it('notes when the file leaves its folder and clears the note when it is seen again', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e1"'));
    const at = new Date('2026-10-20T08:00:00.000Z');
    await w.files.markGone(['other', 'item-1'], at);
    const summary = await w.attention.execute(ADMIN);
    expect(summary.missingFiles).toMatchObject([{ projectCode: 'i200', logType: 'MS', missingSince: at.toISOString() }]);
    expect(summary.allClear).toBe(false);
    expect(summary.missingFiles[0]?.status).toBe('IN_USE');
    // Put back from the recycle bin: the same item and version, so nothing is read again.
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('already-read');
    expect((await w.attention.execute(ADMIN)).missingFiles).toEqual([]);
  });

  it('follows the same file put back as a new item', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e1"'));
    await w.files.markGone(['item-1'], new Date('2026-10-20T08:00:00.000Z'));
    w.sharepoint.set('item-2', msWorkbook('i200'));
    await w.sharePointFile.execute({ ...version('"n1"'), sourceFileRef: 'sp:item-2' });
    expect([...w.files.files.values()]).toMatchObject([{ sharepointItemId: 'item-2', eTag: '"n1"', missingSince: null, status: 'ACTIVE' }]);
  });

  it('retries a failed attempt: the failed version is not treated as read', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    const project = w.projects.add('i200');
    w.rows.failNext = new TypeError('transient');
    await expect(w.sharePointFile.execute(version('"e1"'))).rejects.toThrow('transient');
    w.rows.failNext = null;
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('applied');
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
  });

  it('refuses a version above the import limit without a download, and shows it in the project', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e1"'));
    w.sharepoint.delete('item-1'); // a download would fail
    const huge = { ...version('"e2"'), sizeBytes: MAX_IMPORT_BYTES + 1 };
    expect(await w.sharePointFile.execute(huge)).toBe('too-large');
    const project = [...w.projects.projects.values()][0];
    const run = [...w.runs.runs.values()].at(-1);
    expect(run).toMatchObject({ projectId: project?.id, status: 'REJECTED', rejectReason: { code: 'TOO_LARGE' }, fileETag: '"e2"' });
    expect([...w.files.files.values()].at(-1)).toMatchObject({ status: 'REJECTED', storageKey: null, sha256: null, sizeBytes: MAX_IMPORT_BYTES + 1 });
    expect(w.rows.live(project?.id ?? '', 'UNIFIED')).toBe(51);
    expect(failedSyncEntries((await w.catalog.list({})).reverse())).toHaveLength(1);
    expect(await w.sharePointFile.execute(huge)).toBe('already-read');
  });

  it('records a download that failed on the last try only; the version can still be read later', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e1"'));
    w.sharepoint.delete('item-1');
    await expect(w.sharePointFile.execute(version('"e2"'), false)).rejects.toThrow('no bytes');
    expect(w.runs.runs.size).toBe(1);
    await expect(w.sharePointFile.execute(version('"e2"'), true)).rejects.toThrow('no bytes');
    expect([...w.runs.runs.values()].at(-1)).toMatchObject({ status: 'FAILED', rejectReason: { code: 'FILE_UNREADABLE' } });
    expect(failedSyncEntries((await w.catalog.list({})).reverse())).toHaveLength(1);
    w.sharepoint.set('item-1', msWorkbook('i200', 45));
    expect(await w.sharePointFile.execute(version('"e2"'))).toBe('applied');
  });

  it('a file that names no project is logged and shown to the admins until a later version is read', async () => {
    const w = buildWorld();
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await expect(w.sharePointFile.execute(version('"e1"'))).rejects.toThrow('no bytes');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Submittals/Materials/i200 MS.xlsx'));
    const unmatched = async () => unmatchedEntries((await w.catalog.list({})).reverse()).map((e) => e.lastRun?.rejectReason?.code);
    expect(await unmatched()).toEqual(['FILE_UNREADABLE']);
    w.sharepoint.set('item-1', NOT_A_WORKBOOK);
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('applied');
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/i200 MS\.xlsx.*no known project.*NOT_XLSX/));
    expect(await unmatched()).toEqual(['NOT_XLSX']);
    const { unmatchedFiles, failedFiles, recentFiles, allClear } = await w.attention.execute(ADMIN);
    expect({ failedFiles, recentFiles, allClear }).toEqual({ failedFiles: [], recentFiles: [], allClear: false });
    expect(unmatchedFiles.at(-1)).toMatchObject({ projectId: null, path: 'Submittals/Materials/i200 MS.xlsx', status: 'REFUSED' });
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('already-read');
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e2"'));
    expect(await unmatched()).toEqual([]);
    vi.restoreAllMocks();
  });

  it('two logs of one new project, read together, make one active project', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    w.sharepoint.set('item-2', emptySdWorkbook('I200'));
    const sd = { ...version('"s1"'), sourceFileRef: 'sp:item-2', logType: 'SD' as const };
    await Promise.all([w.sharePointFile.execute(version('"e1"')), w.sharePointFile.execute(sd)]);
    expect([...w.projects.projects.values()]).toMatchObject([{ code: 'i200', status: 'ACTIVE' }]);
    expect(new Set([...w.files.files.values()].map((f) => f.projectId)).size).toBe(1);
  });

  it('makes a PENDING project active once a log of it is applied, also when the same file had been uploaded', async () => {
    const w = buildWorld();
    const bytes = msWorkbook('i200');
    await w.sync.execute(upload(bytes));
    const status = () => [...w.projects.projects.values()].map((p) => p.status);
    expect(status()).toEqual(['PENDING']);
    w.sharepoint.set('item-1', bytes);
    await w.sharePointFile.execute(version('"e1"'));
    expect(status()).toEqual(['ACTIVE']);
    expect(w.runs.runs.size).toBe(1);
  });

  it('a held file leaves a PENDING project as it is; an archived project stays archived', async () => {
    const w = buildWorld();
    const pending = w.projects.add('i200', 'PENDING');
    await w.sync.execute(upload(msWorkbook('i200')));
    w.sharepoint.set('item-1', msWorkbook('i200', 5));
    await w.sharePointFile.execute(version('"e1"'));
    expect([...w.runs.runs.values()].at(-1)?.status).toBe('NEEDS_CONFIRMATION');
    expect((await w.projects.findById(pending.id))?.status).toBe('PENDING');

    const archived = w.projects.add('i300', 'ARCHIVED');
    w.sharepoint.set('item-3', msWorkbook('i300'));
    await expect(w.sharePointFile.execute({ ...version('"a1"'), sourceFileRef: 'sp:item-3' })).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
    expect((await w.projects.findById(archived.id))?.status).toBe('ARCHIVED');
  });

  it.each([
    ['iXXX', 'The Project Code cell still holds the example code'],
    ['', 'Project Code'],
  ])('a file with the Project Code "%s" makes no project and is shown to the admins', async (code, reason) => {
    const w = buildWorld();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    if (code !== '') w.projects.add(code); // left over from before the rule: not used either
    const before = w.projects.projects.size;
    w.sharepoint.set('item-1', msWorkbook(code));
    await w.sharePointFile.execute(version('"e1"'));
    expect(w.projects.projects.size).toBe(before);
    const { unmatchedFiles, failedFiles } = await w.attention.execute(ADMIN);
    expect(failedFiles).toEqual([]);
    expect(unmatchedFiles).toMatchObject([{ projectId: null, status: 'REFUSED' }]);
    expect([...w.runs.runs.values()][0]?.rejectReason).toMatchObject({ code: 'PROJECT_CODE_MISSING', message: expect.stringContaining(reason) as string });
    vi.restoreAllMocks();
  });

  it('a log in use whose next version lost its Project Code is a failed sync of its project', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    await w.sharePointFile.execute(version('"e1"'));
    w.sharepoint.set('item-1', msWorkbook('iXXX'));
    await w.sharePointFile.execute(version('"e2"'));
    const [project] = [...w.projects.projects.values()];
    expect([...w.runs.runs.values()].at(-1)).toMatchObject({ projectId: project?.id, status: 'REJECTED' });
    expect(failedSyncEntries((await w.catalog.list({})).reverse())).toHaveLength(1);
    expect(w.rows.live(project?.id ?? '', 'UNIFIED')).toBe(51);
  });

  it('only an admin deletes a file that names no project; its earlier versions go with it', async () => {
    const w = buildWorld();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    w.sharepoint.set('item-1', NOT_A_WORKBOOK);
    await w.sharePointFile.execute(version('"e1"'));
    await w.sharePointFile.execute(version('"e2"'));
    const id = [...w.files.files.keys()].at(-1) ?? '';
    expect(await w.preview.execute(ADMIN, id, 'delete')).toMatchObject({ allowed: true, projectCode: null, previousFile: null, logBecomesEmpty: false });
    await expect(w.deleteFile.execute(ENGINEER, id)).rejects.toMatchObject({ code: 'NOT_PERMITTED' });
    expect(await w.deleteFile.execute(ADMIN, id)).toEqual({ restoredFileId: null, submittalsDeleted: 0 });
    expect([w.files.files.size, w.runs.runs.size]).toEqual([0, 0]);
    expect((await w.attention.execute(ADMIN)).allClear).toBe(true);
    expect(w.audit.entries).toMatchObject([{ projectId: null, action: 'source-file.deleted', runId: id }]);
    vi.restoreAllMocks();
  });

  it('ignores a reference that is not from SharePoint', async () => {
    const w = buildWorld();
    expect(await w.sharePointFile.execute({ ...version('"e1"'), sourceFileRef: 'upload:abc' })).toBe('not-sharepoint');
  });
});
