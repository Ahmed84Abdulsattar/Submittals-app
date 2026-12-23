import { describe, expect, it } from 'vitest';
import { detectFile, projectCodeInFileName } from './detect-file';
import { MAX_IMPORT_BYTES } from './limits';
import { buildLegacyWorkbook } from './fixtures/build-legacy';
import { buildMsSampleWorkbook } from './fixtures/ms-sample';
import { importLegacy } from './legacy/import-legacy';
import { LEGACY_PROFILES } from './legacy/profiles';
import { writePlainWorkbook } from './write-sheets';

const material = (outcomeHeader: string): Uint8Array =>
  writePlainWorkbook([{ name: 'Log', header: ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date', outcomeHeader], rows: [['P-1', 0, 'Paint', null, null, 'B']] }]);

describe('detectFile (D30)', () => {
  it('refuses a file that is not a workbook, or is too large, before looking for a log', () => {
    const text = detectFile(new TextEncoder().encode('plain text, not a workbook'), 'log.xlsx');
    expect(text).toMatchObject({ kind: 'REFUSED', rejection: { code: 'NOT_XLSX' } });
    expect(detectFile(new Uint8Array(MAX_IMPORT_BYTES + 1), 'log.xlsx')).toMatchObject({ kind: 'REFUSED', rejection: { code: 'TOO_LARGE' } });
  });

  it('knows the unified template from its log sheet', () => {
    expect(detectFile(buildMsSampleWorkbook(), 'x.xlsx')).toEqual({ kind: 'UNIFIED', logType: 'MS' });
  });

  it('knows every registered old log: log type and project come from the profile', () => {
    const row = { submittalRef: 'R-1', rev: 0, subcontractor: 'S', drawingNo: 'D', title: 'T', drawingTitle: 'T', materialDescription: 'M', dateSubmitted: '2026-08-01', status: 'B' } as const;
    for (const profile of LEGACY_PROFILES) {
      expect(detectFile(buildLegacyWorkbook(profile, [row]), 'any.xlsx'), profile.id).toMatchObject({
        kind: 'LEGACY', logType: profile.logType, projectCode: profile.project, codeSource: 'PROFILE', profileId: expect.stringContaining(`legacy-${profile.project}-`), ready: true,
      });
    }
  });

  it('reads the i121 Shop Drawing log by its registered profile, not by header text: drawing numbers and titles are kept', () => {
    const profile = LEGACY_PROFILES.find((p) => p.project === 'i121' && p.logType === 'SD');
    if (profile === undefined) throw new TypeError('no i121 SD profile');
    const base = { submittalRef: 'LEG-1', rev: 1, discipline: 'STR', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', status: 'A', title: 'Plan' } as const;
    const bytes = buildLegacyWorkbook(profile, [{ ...base, drawingNo: 'D1', drawingTitle: 'Plan' }, { ...base, drawingNo: 'D2', drawingTitle: 'Section' }]);
    const found = detectFile(bytes, 'i121-legacy-sd-log.xlsx');
    expect(found).toMatchObject({ kind: 'LEGACY', profileId: profile.id, detection: null });
    const read = importLegacy(bytes, { profileId: profile.id, sourceFileId: 'f' });
    expect(read.records).toHaveLength(1);
    expect(read.records[0]?.data.drawings.map((d) => `${d.drawingNo}:${d.title}`)).toEqual(['D1:Plan', 'D2:Section']);
    expect(read.warnings.map((w) => w.code)).not.toContain('MIXED_DRAWING_STATUS');
  });

  it('detects an unregistered old log from its columns; the code comes from the file name', () => {
    expect(detectFile(material('Consultant Code'), 'i121 materials.xlsx')).toMatchObject({ kind: 'LEGACY', logType: 'MS', projectCode: 'i121', codeSource: 'FILE_NAME', profileId: null, ready: true });
    expect(detectFile(material('Consultant Code'), 'materials.xlsx')).toMatchObject({ projectCode: null, codeSource: null });
  });

  it('flags a layout that needs the admin\'s mapping, and refuses what is not a log or not a workbook', () => {
    expect(detectFile(material('Outcome'), 'a.xlsx')).toMatchObject({ kind: 'LEGACY', logType: 'MS', logTypeDetected: true, ready: false });
    expect(detectFile(writePlainWorkbook([{ name: 'S', header: ['foo', 'bar'], rows: [] }]), 'a.xlsx')).toMatchObject({ kind: 'REFUSED', rejection: { code: 'LEGACY_PROFILE_NOT_RECOGNISED' } });
    expect(detectFile(new TextEncoder().encode('nope'), 'a.xlsx')).toMatchObject({ kind: 'REFUSED', rejection: { code: 'NOT_XLSX' } });
  });
});

describe('detectFile: columns that fit both logs (D30)', () => {
  const generic = (outcomeHeader: string): Uint8Array =>
    writePlainWorkbook([{ name: 'Log', header: ['Transmittal No', 'Revision', 'Date Submitted', 'Subject', outcomeHeader], rows: [['SD-001', 0, '2026-01-12', 'Facade', 'A']] }]);

  it('is not refused: SD is proposed and the mapping step asks the user (log type editable), even when every column is known', () => {
    for (const header of ['Outcome', 'Status']) {
      const found = detectFile(generic(header), 'typed-code.xlsx');
      expect(found, header).toMatchObject({ kind: 'LEGACY', logType: 'SD', logTypeDetected: false, ready: false, profileId: null });
      if (found.kind !== 'LEGACY') throw new TypeError(`expected an old-format log, got ${found.kind}`);
      expect(found.detection?.sheets[0]?.sheet).toBe('Log');
    }
  });
});

describe('projectCodeInFileName', () => {
  it('finds i + digits as a whole token', () => {
    expect(projectCodeInFileName('i121_SD_Log.xlsx')).toBe('i121');
    expect(projectCodeInFileName('MS I134 rev3.xlsx')).toBe('I134');
    expect(projectCodeInFileName('Material (i1280).xlsx')).toBe('i1280');
    expect(projectCodeInFileName('invoice12.xlsx')).toBeNull();
    expect(projectCodeInFileName('ii121.xlsx')).toBeNull();
    expect(projectCodeInFileName('log.xlsx')).toBeNull();
  });
});
