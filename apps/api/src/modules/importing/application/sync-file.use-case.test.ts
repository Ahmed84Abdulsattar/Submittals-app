import { describe, expect, it } from 'vitest';
import { ADMIN, ENGINEER, buildWorld } from './importing.fixture';
import { NOT_A_WORKBOOK, emptySdWorkbook, msWorkbook, upload } from './workbooks.fixture';

describe('SyncFile: a unified upload', () => {
  it('creates an ACTIVE project for an unknown Project Code (no approval step) and applies the file as the system of record', async () => {
    const w = buildWorld();
    const outcome = await w.sync.execute(upload(msWorkbook('i200')));
    const project = [...w.projects.projects.values()][0];
    expect(project).toMatchObject({ code: 'i200', status: 'ACTIVE' });
    expect(outcome.run).toMatchObject({ status: 'SUCCEEDED', createdProject: true, projectId: project?.id, source: 'UNIFIED', logType: 'MS' });
    expect(outcome.run.counts).toMatchObject({ rows: 51, new: 51, changed: 0, removed: 0, skipped: 0 });
    expect(w.rows.live(project?.id ?? '', 'UNIFIED')).toBe(51);
    expect(w.projects.patches).toHaveLength(1);
    expect([...w.files.files.values()].map((f) => f.status)).toEqual(['ACTIVE']);
    expect(w.bus.names()).toEqual(['LogSynced']);
  });

  it('applies a second version as changes, supersedes the previous file, and keeps one ACTIVE file per log', async () => {
    const w = buildWorld();
    await w.sync.execute(upload(msWorkbook('i200')));
    const bytes = msWorkbook('i200', 45);
    const second = await w.sync.execute(upload(bytes));
    expect(second.run.counts).toMatchObject({ new: 0, changed: 0, unchanged: 45, removed: 6 });
    const statuses = [...w.files.files.values()].map((f) => f.status).sort();
    expect(statuses).toEqual(['ACTIVE', 'SUPERSEDED']);
  });

  it('answers the same bytes again with the previous run and changes nothing (idempotent)', async () => {
    const w = buildWorld();
    const bytes = msWorkbook('i200');
    const first = await w.sync.execute(upload(bytes));
    const again = await w.sync.execute(upload(bytes));
    expect(again.reused).toBe(true);
    expect(again.run.id).toBe(first.run.id);
    expect(w.runs.runs.size).toBe(1);
    expect(w.rows.applyCalls).toBe(1);
  });

  it('refuses a file that is not a workbook; the last good data stays and the failure is recorded for a known project', async () => {
    const w = buildWorld();
    const project = w.projects.add('i200');
    await w.sync.execute(upload(msWorkbook('i200'), { projectId: project.id }));
    const rejected = await w.sync.execute(upload(NOT_A_WORKBOOK, { projectId: project.id }));
    expect(rejected.rejection).toMatchObject({ code: 'NOT_XLSX' });
    expect(rejected.run.status).toBe('REJECTED');
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
    expect([...w.runs.runs.values()].map((r) => r.status).sort()).toEqual(['REJECTED', 'SUCCEEDED']);
    expect(w.bus.names()).toEqual(['LogSynced', 'SyncFailed']);
  });

  it('records nothing for a rejected file whose project is unknown', async () => {
    const w = buildWorld();
    const outcome = await w.sync.execute(upload(NOT_A_WORKBOOK));
    expect(outcome.rejection?.code).toBe('NOT_XLSX');
    expect(w.projects.projects.size).toBe(0);
    expect(w.runs.runs.size).toBe(0);
  });

  it('rejects a file whose Project Code is another project, and a wrong log type', async () => {
    const w = buildWorld();
    const project = w.projects.add('i200');
    const mismatch = await w.sync.execute(upload(msWorkbook('someone-else'), { projectId: project.id }));
    expect(mismatch.rejection?.code).toBe('PROJECT_CODE_MISMATCH');
    const wrongLog = await w.sync.execute(upload(emptySdWorkbook('i200'), { projectId: project.id, logType: 'MS' }));
    expect(wrongLog.rejection?.code).toBe('SHEET_NOT_FOUND');
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(0);
  });

  it('lets only an admin add a project, and hides a project the caller cannot see', async () => {
    const w = buildWorld();
    await expect(w.sync.execute(upload(msWorkbook('i300'), { actor: ENGINEER }))).rejects.toMatchObject({ code: 'NEW_PROJECT_NEEDS_ADMIN' });
    w.projects.add('i300');
    await expect(w.sync.execute(upload(msWorkbook('i300'), { actor: ENGINEER }))).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
    expect(w.rows.applyCalls).toBe(0);
    const project = [...w.projects.projects.values()][0];
    w.projects.members.set(ENGINEER.userId ?? '', new Set([project?.id ?? '']));
    const ok = await w.sync.execute(upload(msWorkbook('i300'), { actor: ENGINEER }));
    expect(ok.run.status).toBe('SUCCEEDED');
  });

  it('a dry run reports without applying or creating anything, even for an unknown project', async () => {
    const w = buildWorld();
    const dry = await w.sync.execute(upload(msWorkbook('i400'), { dryRun: true }));
    expect(dry.run).toMatchObject({ status: 'DRY_RUN', dryRun: true, createdProject: true });
    expect(dry.run.counts.new).toBe(51);
    expect(w.projects.projects.size).toBe(0);
    expect(w.runs.runs.size).toBe(0);
    expect(w.rows.applyCalls).toBe(0);
    expect(w.bus.events).toEqual([]);
  });

  it('rolls everything back when the apply fails, records a FAILED run and keeps the last good data', async () => {
    const w = buildWorld();
    const project = w.projects.add('i500');
    await w.sync.execute(upload(msWorkbook('i500'), { projectId: project.id }));
    w.rows.failNext = new TypeError('database went away');
    await expect(w.sync.execute(upload(msWorkbook('i500', 45), { projectId: project.id }))).rejects.toThrow('database went away');
    w.rows.failNext = null;
    expect(w.rows.live(project.id, 'UNIFIED')).toBe(51);
    const statuses = [...w.runs.runs.values()].map((r) => r.status).sort();
    expect(statuses).toEqual(['FAILED', 'SUCCEEDED']);
    expect([...w.files.files.values()].filter((f) => f.status === 'ACTIVE')).toHaveLength(1);
    expect(w.bus.names()).toEqual(['LogSynced', 'SyncFailed']);
  });

  it('stores the file name admin sees and records the creator of the run', async () => {
    const w = buildWorld();
    const out = await w.sync.execute(upload(msWorkbook('i600'), { fileName: 'i600 MS.xlsx' }));
    const file = [...w.files.files.values()][0];
    expect(file).toMatchObject({ fileName: 'i600 MS.xlsx', createdBy: ADMIN.userId, origin: 'UPLOAD', status: 'ACTIVE' });
    expect(out.run.trigger).toBe('UPLOAD');
  });
});
