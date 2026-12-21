import { writePlainWorkbook } from '@innovo/importer';
import { describe, expect, it } from 'vitest';
import { ADMIN, buildWorld, type World } from './importing.fixture';
import { msWorkbook, upload } from './workbooks.fixture';

const serial = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

/** An old-format Material log the generic detection reads (recognisable headers). */
const oldMaterial = (): Uint8Array =>
  writePlainWorkbook([{
    name: 'Log',
    header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'],
    rows: [['P-1', 0, 'Paint', serial('2026-08-01'), serial('2026-08-10'), 'B']],
  }]);

async function ready(w: World, bytes: Uint8Array, name: string) {
  const analysis = await w.analyse.execute(ADMIN, name, bytes);
  if (analysis.outcome !== 'READY') throw new TypeError(`expected READY, got ${analysis.outcome}`);
  return analysis;
}

/** The summary warns BEFORE Import when the commit would be refused for the project's state (i121 was archived). */
describe('AnalyseUpload: blockedReason', () => {
  it('an ARCHIVED project: READY, canCommit false, PROJECT_ARCHIVED with the commit words; the commit refuses alike', async () => {
    const w = buildWorld();
    w.projects.add('i630', 'ARCHIVED');
    const a = await ready(w, msWorkbook('i630'), 'a.xlsx');
    expect(a).toMatchObject({ canCommit: false, blockedReason: { code: 'PROJECT_ARCHIVED', message: 'Project i630 is archived; activate it before importing.' } });
    await expect(w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: 'i630' })).rejects.toMatchObject({ code: 'PROJECT_ARCHIVED' });
  });

  it('an old-format file for a log that switched to the unified file: LEGACY_UPLOAD_REFUSED', async () => {
    const w = buildWorld();
    const p = w.projects.add('i631');
    await w.sync.execute(upload(msWorkbook('i631'), { projectId: p.id }));
    const a = await ready(w, oldMaterial(), 'i631 - Material Submittal Log.xlsx');
    expect(a).toMatchObject({ format: 'LEGACY', logType: 'MS', canCommit: false, blockedReason: { code: 'LEGACY_UPLOAD_REFUSED' } });
    await expect(w.commit.execute(ADMIN, a.uploadId, { logType: 'MS', projectCode: 'i631' })).rejects.toMatchObject({ code: 'LEGACY_UPLOAD_REFUSED' });
  });

  it('an active project with no unified file: no block', async () => {
    const w = buildWorld();
    w.projects.add('i632');
    const a = await ready(w, oldMaterial(), 'i632 - Material Submittal Log.xlsx');
    expect(a.canCommit).toBe(true);
    expect(a.blockedReason).toBeUndefined();
  });
});
