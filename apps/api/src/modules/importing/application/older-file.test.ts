import { describe, expect, it } from 'vitest';
import { buildWorld } from './importing.fixture';
import { olderThanInUse } from './older-file';
import type { ParsedFile } from './parse-file';
import { msWorkbook, upload } from './workbooks.fixture';

const parsed = (fileLastSaved: string | null, over: Partial<ParsedFile> = {}): ParsedFile =>
  ({ source: 'UNIFIED', logType: 'MS', fileLastSaved, ...over }) as ParsedFile;

/** A project whose Material log is in use, last saved on 15 Dec 2026 (null: the file had no last-saved time). */
async function world(savedAt: string | null) {
  const w = buildWorld();
  const project = w.projects.add('i300');
  const { run } = await w.sync.execute(upload(msWorkbook('i300'), { projectId: project.id, fileName: 'current.xlsx' }));
  const file = w.files.files.get(run.fileId);
  if (file === undefined) throw new TypeError('the imported file is missing');
  if (savedAt !== null) w.files.files.set(file.id, { ...file, lastModifiedAt: new Date(savedAt) });
  return { w, project };
}

const IN_USE = '2026-12-15T10:00:00.000Z';

describe('olderThanInUse: a manual upload saved before the file in use', () => {
  it('names both times and the file in use', async () => {
    const { w, project } = await world(IN_USE);
    expect(await olderThanInUse(w.files, w.runs, project, parsed('2026-10-19T07:00:00.000Z'))).toEqual({
      fileSavedAt: '2026-10-19T07:00:00.000Z', inUseSavedAt: IN_USE, inUseFileName: 'current.xlsx',
    });
  });

  it('says nothing for the same file, a newer one, another log, an old-format file or a new project', async () => {
    const { w, project } = await world(IN_USE);
    const older = '2026-10-19T07:00:00.000Z';
    for (const file of [parsed(IN_USE), parsed('2026-12-16T07:00:00.000Z'), parsed(older, { logType: 'SD' }), parsed(older, { source: 'LEGACY' })]) {
      expect(await olderThanInUse(w.files, w.runs, project, file)).toBeNull();
    }
    expect(await olderThanInUse(w.files, w.runs, null, parsed(older))).toBeNull();
  });

  it('says nothing when a last-saved time is not known on either side', async () => {
    const known = await world(IN_USE);
    expect(await olderThanInUse(known.w.files, known.w.runs, known.project, parsed(null))).toBeNull();
    const unknown = await world(null);
    expect(await olderThanInUse(unknown.w.files, unknown.w.runs, unknown.project, parsed('2020-01-01T00:00:00.000Z'))).toBeNull();
  });
});
