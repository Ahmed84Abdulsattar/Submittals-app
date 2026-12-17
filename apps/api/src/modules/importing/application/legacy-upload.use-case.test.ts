import { writeWorkbook } from '@innovo/importer';
import { describe, expect, it } from 'vitest';
import { ADMIN, buildWorld, type World } from './importing.fixture';
import { legacyMsWorkbook, msWorkbook, upload } from './workbooks.fixture';

const serial = (iso: string): number => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000);

const rows = (status: string) => [
  ['P-1', 0, 'Paint', serial('2026-08-01'), serial('2026-08-10'), 'B'],
  ['P-2', 0, 'Tiles', serial('2026-08-02'), null, null],
].map((r) => (r[5] === null ? r : [...r.slice(0, 5), status]));

/** A material log of a project nobody wrote a profile for: recognisable headers. */
const recognisable = (): Uint8Array =>
  writeWorkbook([{ name: 'Log', header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Consultant Code'], rows: rows('B') }]);
/** The same, but the status column is called "Outcome": one required field is missing. */
const partial = (): Uint8Array =>
  writeWorkbook([{ name: 'Log', header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', 'Outcome'], rows: rows('C') }]);
const unreadable = (): Uint8Array => writeWorkbook([{ name: 'Sheet1', header: ['foo', 'bar'], rows: [['1', '2']] }]);

const input = (w: World, projectId: string, bytes: Uint8Array, extra: Record<string, unknown> = {}) => ({
  actor: ADMIN, projectId, fileName: 'old.xlsx', bytes, logType: 'MS' as const, profileId: null, replacesFileId: null, dryRun: false, ...extra,
});

async function project(w: World, code = 'i900') {
  return w.projects.add(code);
}

describe('LegacyUpload: any project (D23)', () => {
  it('detects the layout, imports, saves the mapping as the project profile (audited) and uses it for the next upload', async () => {
    const w = buildWorld();
    const p = await project(w);
    const first = await w.legacyUpload.upload(input(w, p.id, recognisable()));
    expect(first).toMatchObject({ kind: 'run', outcome: { run: { source: 'LEGACY', logType: 'MS' } } });
    expect(w.rows.live(p.id, 'LEGACY')).toBe(2);
    expect([...w.mappings.saved.keys()]).toEqual(['legacy-custom-i900-ms']);
    expect(w.audit.entries.map((e) => e.action)).toEqual(['legacy.mapping.saved']);
    expect(w.audit.entries[0]?.detail).toMatchObject({ version: 1, logType: 'MS', sheet: 'Log', headerRow: 1, columns: { submittalRef: 'Submittal Reference No', status: 'Consultant Code' } });
    expect([...w.files.files.values()][0]).toMatchObject({ profileId: 'legacy-custom-i900-ms', origin: 'LEGACY_UPLOAD', dashboardFigures: null });
    const second = await w.legacyUpload.upload(input(w, p.id, recognisable(), { fileName: 'again.xlsx' }));
    expect(second.kind).toBe('run');
    expect(w.audit.entries).toHaveLength(1);
  });

  it('asks for the mapping when a required field is not recognised, writes nothing, then imports the confirmed mapping', async () => {
    const w = buildWorld();
    const p = await project(w);
    const asked = await w.legacyUpload.upload(input(w, p.id, partial()));
    if (asked.kind !== 'mapping-required') throw new TypeError(`expected mapping-required, got ${asked.kind}`);
    expect(asked.value).toMatchObject({ outcome: 'MAPPING_REQUIRED', logType: 'MS', sheet: 'Log', fileName: 'old.xlsx' });
    expect(asked.value.sheets[0]?.missing).toEqual(['status']);
    expect(asked.value.sheets[0]?.headers[0]).toEqual({ column: 1, letter: 'A', header: 'Submittal Reference No' });
    expect(asked.value.fields.find((f) => f.field === 'status')?.required).toBe(true);
    expect(w.rows.live(p.id, 'LEGACY')).toBe(0);
    expect(w.files.files.size).toBe(0);
    expect(w.mappings.saved.size).toBe(0);

    const proposed = asked.value.sheets[0]?.proposed ?? {};
    const outcome = await w.legacyUpload.confirm(ADMIN, p.id, {
      uploadId: asked.value.uploadId, logType: 'MS', sheet: 'Log', headerRow: 1, columns: { ...proposed, status: 'Outcome' },
    });
    expect(outcome.run).toMatchObject({ source: 'LEGACY', status: expect.stringMatching(/SUCCEEDED/) });
    expect(w.rows.live(p.id, 'LEGACY')).toBe(2);
    expect(w.mappings.saved.size).toBe(1);
    expect(w.pending.uploads.size).toBe(0);
    const next = await w.legacyUpload.upload(input(w, p.id, partial(), { fileName: 'next.xlsx' }));
    expect(next.kind).toBe('run');
  });

  it('refuses an unknown or expired upload (404), and a mapping the file does not fit (nothing saved)', async () => {
    const w = buildWorld();
    const p = await project(w);
    await expect(w.legacyUpload.confirm(ADMIN, p.id, { uploadId: 'nope', logType: 'MS', sheet: 'Log', headerRow: 1, columns: {} })).rejects.toMatchObject({ code: 'LEGACY_UPLOAD_NOT_FOUND' });
    const asked = await w.legacyUpload.upload(input(w, p.id, partial()));
    if (asked.kind !== 'mapping-required') throw new TypeError('expected mapping-required');
    const base = { uploadId: asked.value.uploadId, logType: 'MS' as const, sheet: 'Log', headerRow: 1 };
    await expect(w.legacyUpload.confirm(ADMIN, p.id, { ...base, columns: { submittalRef: 'Submittal Reference No', status: 'Nope' } })).rejects.toMatchObject({ code: 'LEGACY_MAPPING_INVALID' });
    await expect(w.legacyUpload.confirm(ADMIN, p.id, { ...base, columns: { bogus: 'Rev' } })).rejects.toMatchObject({ code: 'LEGACY_MAPPING_INVALID' });
    expect(w.mappings.saved.size).toBe(0);
    const other = await project(w, 'i901');
    await expect(w.legacyUpload.confirm(ADMIN, other.id, { ...base, columns: {} })).rejects.toMatchObject({ code: 'LEGACY_UPLOAD_NOT_FOUND' });
  });

  it('rejects a file in which no sheet looks like a log', async () => {
    const w = buildWorld();
    const p = await project(w);
    expect(await w.legacyUpload.upload(input(w, p.id, unreadable()))).toMatchObject({ kind: 'rejected', rejection: { code: 'LEGACY_PROFILE_NOT_RECOGNISED' } });
    expect(await w.legacyUpload.upload(input(w, p.id, new TextEncoder().encode('nope')))).toMatchObject({ kind: 'rejected', rejection: { code: 'NOT_XLSX' } });
  });

  it('a registered profile of the project wins over detection', async () => {
    const w = buildWorld();
    const legacy = legacyMsWorkbook();
    const p = await project(w, legacy.projectCode);
    const result = await w.legacyUpload.upload(input(w, p.id, legacy.bytes));
    expect(result.kind).toBe('run');
    expect([...w.files.files.values()][0]?.profileId).toBe(legacy.profileId);
    expect(w.mappings.saved.size).toBe(0);
  });

  it('is refused once the log switched to the unified file, whatever the file', async () => {
    const w = buildWorld();
    const p = await project(w);
    await w.sync.execute(upload(msWorkbook('i900'), { projectId: p.id }));
    await expect(w.legacyUpload.upload(input(w, p.id, recognisable()))).rejects.toMatchObject({ code: 'LEGACY_UPLOAD_REFUSED' });
    await expect(w.legacyUpload.upload(input(w, p.id, unreadable()))).rejects.toMatchObject({ code: 'LEGACY_UPLOAD_REFUSED' });
  });
});
