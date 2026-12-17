import { describe, expect, it } from 'vitest';
import { ADMIN, buildWorld } from './importing.fixture';
import { msWorkbook, upload } from './workbooks.fixture';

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
  });

  it('reads the file as the system, starts a PENDING project, shows SharePoint last-saved time, and skips a version already read', async () => {
    const w = buildWorld();
    w.sharepoint.set('item-1', msWorkbook('i200'));
    expect(await w.sharePointFile.execute(version('"e1"'))).toBe('applied');
    const [project] = [...w.projects.projects.values()];
    expect(project).toMatchObject({ code: 'i200', status: 'PENDING' });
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

  it('ignores a reference that is not from SharePoint', async () => {
    const w = buildWorld();
    expect(await w.sharePointFile.execute({ ...version('"e1"'), sourceFileRef: 'upload:abc' })).toBe('not-sharepoint');
  });
});
