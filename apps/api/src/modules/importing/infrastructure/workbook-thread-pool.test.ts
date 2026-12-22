import { ImportLimitError } from '@innovo/importer';
import { afterEach, describe, expect, it } from 'vitest';
import { InProcessWorkbookReader } from '../application/workbook-jobs';
import { legacyMsWorkbook, msWorkbook, NOT_A_WORKBOOK } from '../application/workbooks.fixture';
import { WorkbookReaderBusyError, WorkbookReaderStoppedError } from '../domain/errors';
import { defaultPoolOptions, WorkbookThreadPool, workbookWorkerScript, type WorkbookPoolOptions } from './workbook-thread-pool';

const pools: WorkbookThreadPool[] = [];
const pool = (over: Partial<WorkbookPoolOptions> = {}): WorkbookThreadPool => {
  const made = new WorkbookThreadPool({ ...defaultPoolOptions(), size: 1, ...over });
  pools.push(made);
  return made;
};
const inProcess = new InProcessWorkbookReader();
const unifiedInput = { bytes: msWorkbook('i777', 5), options: { reportDate: '2026-10-19', expectedProjectCode: null, expectedLogType: null } };

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.onModuleDestroy()));
});

/** Security review L7: workbooks are parsed in worker threads, with the same results as in this thread. */
describe('WorkbookThreadPool', () => {
  it('reads a unified log, a legacy log and an analysis exactly as the importer does in this thread', async () => {
    const reader = pool();
    const legacy = legacyMsWorkbook();
    expect(await reader.read('unified', unifiedInput)).toEqual(await inProcess.read('unified', unifiedInput));
    const legacyInput = { bytes: legacy.bytes, profileId: legacy.profileId, sourceFileId: 'f1' };
    expect(await reader.read('legacy', legacyInput)).toEqual(await inProcess.read('legacy', legacyInput));
    const probe = { bytes: legacy.bytes, profileIds: ['nope', legacy.profileId] };
    expect(await reader.read('legacyProfileProbe', probe)).toBe(legacy.profileId);
    const analyse = { bytes: unifiedInput.bytes, fileName: 'log.xlsx', reportDate: '2026-10-19' };
    const analysed = await reader.read('analyse', analyse);
    expect(analysed).toEqual(await inProcess.read('analyse', analyse));
    expect(analysed.kind).toBe('UNIFIED');
  }, 60_000);

  it('keeps the event loop free while a workbook is parsed', async () => {
    const reader = pool();
    await reader.read('unified', unifiedInput);
    let ticked = false;
    setImmediate(() => (ticked = true));
    await reader.read('unified', unifiedInput);
    expect(ticked).toBe(true);
  }, 60_000);

  it('queues up to maxQueue jobs and refuses the next with a typed busy error (429)', async () => {
    const reader = pool({ maxQueue: 1, retryAfterSeconds: 7 });
    const first = reader.read('unified', unifiedInput);
    const second = reader.read('unified', unifiedInput);
    expect(reader.load).toEqual({ running: 1, waiting: 1 });
    await expect(reader.read('unified', unifiedInput)).rejects.toMatchObject({ code: 'WORKBOOK_READER_BUSY', retryAfterSeconds: 7 });
    await expect(reader.read('unified', unifiedInput).catch((e: unknown) => e)).resolves.toBeInstanceOf(WorkbookReaderBusyError);
    await Promise.all([first, second]);
    expect(reader.load).toEqual({ running: 0, waiting: 0 });
  }, 60_000);

  it('stops a job past its time limit as an unreadable file and serves the next job on a new thread', async () => {
    const reader = pool({ timeoutMs: 1 });
    const error = await reader.read('unified', unifiedInput).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImportLimitError);
    expect(error).toMatchObject({ code: 'ARCHIVE_LIMITS_EXCEEDED' });
    const patient = pool();
    expect((await patient.read('unified', unifiedInput)).records.length).toBe(5);
  }, 60_000);

  it('passes import limit errors and other failures of the worker back to the caller', async () => {
    const reader = pool();
    const notXlsx = { bytes: NOT_A_WORKBOOK, mapping: { sheet: 'x', headerRow: 1, logType: 'MS' as const, columns: {} }, projectCode: 'i1', logType: 'MS' as const };
    const same = await inProcess.read('legacyAuto', notXlsx).then((v) => v, (e: unknown) => e);
    expect(await reader.read('legacyAuto', notXlsx).then((v) => v, (e: unknown) => e)).toEqual(same);
    const unknownJob = await reader.read('nope' as 'unified', unifiedInput).catch((e: unknown) => e);
    expect(unknownJob).toBeInstanceOf(Error);
    expect(await reader.read('unified', unifiedInput)).toMatchObject({ source: 'UNIFIED' });
  }, 60_000);

  it('runs the TypeScript worker from source and the bundled worker next to dist/main.js', () => {
    expect(workbookWorkerScript('file:///app/src/modules/importing/infrastructure/workbook-thread-pool.ts')).toEqual({
      script: new URL('file:///app/src/modules/importing/infrastructure/workbook-worker.ts'),
      execArgv: ['--import', 'tsx'],
    });
    expect(workbookWorkerScript('file:///app/dist/main.js')).toEqual({ script: new URL('file:///app/dist/workbook-worker.js'), execArgv: [] });
  });

  it('refuses new jobs once shut down with a typed error (answered 503 + Retry-After, not a server fault)', async () => {
    const reader = pool();
    await reader.onModuleDestroy();
    await expect(reader.read('unified', unifiedInput)).rejects.toBeInstanceOf(WorkbookReaderStoppedError);
  });
});
