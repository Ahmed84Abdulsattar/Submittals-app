import { describe, expect, it } from 'vitest';
import { computeKpis, evaluateRows, type SubmittalRowData } from '@innovo/domain';
import { buildLegacyWorkbook, type LegacyFixtureRow } from '../fixtures/build-legacy';
import { BUILTIN_LISTS } from '../unified/lists';
import { projectSettingsFromImport } from '../unified/settings';
import { CATEGORY_MAP_A } from './category-map-a';
import { CATEGORY_MAP_B } from './category-map-b';
import { MAX_IMPORT_BYTES } from '../limits';
import { importLegacy } from './import-legacy';
import type { LegacyProfile } from './legacy-types';
import { LEGACY_PROFILES } from './profiles';

const TODAY = '2026-10-19';
const CATEGORIES = { ...CATEGORY_MAP_A, ...CATEGORY_MAP_B };

/** A raw category value of the project that the category map knows (SD profiles that track a category). */
function knownCategory(profile: LegacyProfile): string | null {
  if (!profile.categoryTracked) return null;
  return (CATEGORIES[profile.project] ?? []).find(([, category]) => category !== 'Omitted (MEP)')?.[0] ?? null;
}

const base = (ref: string, rev: number, over: LegacyFixtureRow): LegacyFixtureRow => ({
  submittalRef: ref, rev, discipline: 'STR', dateSubmitted: '2026-09-01', dateReturned: '2026-09-10', status: 'B', ...over,
});

function sdRows(profile: LegacyProfile): LegacyFixtureRow[] {
  const category = knownCategory(profile);
  const cat: LegacyFixtureRow = category === null ? {} : { category };
  return [
    base('R1', 0, { ...cat, drawingNo: 'D1', status: 'B' }),
    base('R1', 0, { ...cat, drawingNo: 'D2', status: 'C', dateReturned: '2026-09-12' }),
    base('R1', 0, { ...cat, drawingNo: 'D3', dateSubmitted: null }),
    base('R1', 1, { ...cat, drawingNo: 'D1', status: 'A', dateSubmitted: '2026-09-20', dateReturned: '2026-09-25' }),
    base('R2', 0, { ...cat, discipline: 'Electrical' }),
    base('R3', 0, { ...cat, drawingNo: 'D1', dateSubmitted: null }),
    base('R3', 0, { ...cat, drawingNo: 'D2', dateSubmitted: null }),
    base('R4', 0, { ...cat, dateSubmitted: '2026-10-01', dateReturned: null, status: null }),
    base('R5', 0, { ...cat, status: 'fyi' }),
    base('R6', 0, { ...cat, state: 'W', status: 'B' }),
    { ...base('-', 0, cat), submittalRef: null },
  ];
}

function msRows(): LegacyFixtureRow[] {
  return [
    base('M1', 0, { status: 'C' }),
    base('M1', 1, { status: 'D', dateSubmitted: '2026-09-20', dateReturned: '2026-09-25' }),
    base('M2', 0, {}),
    base('M2', 0, {}),
    base('M3', 0, { discipline: 'ELE' }),
    base('M4', 0, { dateSubmitted: null }),
    base('M5', 0, { dateSubmitted: '2026-10-01', dateReturned: null, status: null }),
    base('M6', 0, { status: 'Code 2' }),
    { ...base('-', 0, {}), submittalRef: null },
  ];
}

function run(profile: LegacyProfile, rows: readonly LegacyFixtureRow[]) {
  return importLegacy(buildLegacyWorkbook(profile, rows), { profileId: profile.id, sourceFileId: 'file-1' });
}

function kpisOf(profile: LegacyProfile, rows: readonly SubmittalRowData[]) {
  const settings = projectSettingsFromImport(BUILTIN_LISTS, profile.suggestedReviewDays);
  return { kpis: computeKpis(rows, settings, { today: TODAY }), evaluated: evaluateRows(rows, settings, TODAY) };
}

describe.each(LEGACY_PROFILES.filter((p) => p.logType === 'SD'))('Shop Drawing profile $id', (profile) => {
  const result = run(profile, sdRows(profile));
  const rows = result.records.map((r) => r.data);

  it('combines drawings per Ref + Rev, excludes MEP, skips only rows without a Ref', () => {
    expect(result.rejection).toBeNull();
    expect(result.summary).toMatchObject({ drawingRows: 7, rowsImported: 5, rowsSkipped: 1, rowsInReview: 1, reviewSourceRows: 2, mepExcluded: 1 });
    const combined = rows.find((r) => r.submittalRef === 'R1' && r.rev === 0);
    expect(combined).toMatchObject({ consultantCode: 'C', sheetCount: 3, dateSubmitted: '2026-09-01', source: 'LEGACY', sourceFileId: 'file-1', overdueSource: 'CALCULATED' });
    expect(combined?.drawings.map((d) => [d.drawingNo, d.status])).toEqual([['D1', 'B'], ['D2', 'C'], ['D3', 'B']]);
    expect(result.warnings.filter((w) => w.code === 'MIXED_DRAWING_STATUS')).toHaveLength(1);
    expect(result.skipped.map((s) => [s.reason, s.ref ?? null]).sort()).toEqual([['MEP_EXCLUDED', 'R2'], ['MISSING_MANDATORY', null]]);
  });

  it('D33: drawings are combined first; a submittal with no dated drawing is held for review, an undated drawing of a dated one joins it', () => {
    expect(result.review).toHaveLength(1);
    const [held] = result.review;
    expect(held).toMatchObject({ ref: 'R3', rev: 0, reason: 'MISSING_MANDATORY', missing: ['Date Submitted'], row: profile.firstDataRow + 5 });
    expect(held?.data).toMatchObject({ submittalRef: 'R3', dateSubmitted: null, sheetCount: 2, source: 'LEGACY' });
    expect(held?.hash).toMatch(/^[0-9a-f]+$/);
    expect(rows.some((r) => r.submittalRef === 'R3')).toBe(false);
  });

  it('recomputes L / S / X, maps statuses, and calculates overdue for UR only', () => {
    const { kpis, evaluated } = kpisOf(profile, rows);
    expect(kpis.revisionStates).toEqual({ L: 3, S: 1, X: 1 });
    expect(kpis.statusCounts).toMatchObject({ A: 1, E: 1, UR: 1, B: 0, C: 0 });
    const overdue = evaluated.find((e) => e.row.submittalRef === 'R4')?.overdueDays;
    expect(overdue).toBe(18 - profile.suggestedReviewDays.rev0);
  });

  it('flags the log as legacy and unique keys per record', () => {
    expect(result.fileWarnings.map((w) => w.code)).toContain('LEGACY_FILE');
    expect(result.fileWarnings.some((w) => w.code === 'CATEGORY_NOT_TRACKED')).toBe(!profile.categoryTracked);
    expect(new Set(result.records.map((r) => r.rowKey)).size).toBe(result.records.length);
    expect(result.warnings.filter((w) => w.code === 'UNKNOWN_CATEGORY')).toHaveLength(0);
  });
});

describe.each(LEGACY_PROFILES.filter((p) => p.logType === 'MS'))('Material profile $id', (profile) => {
  const result = run(profile, msRows());
  const rows = result.records.map((r) => r.data);

  it('imports every revision 1:1, flags duplicates, excludes MEP, holds undated rows for review, skips rows without a Ref', () => {
    expect(result.rejection).toBeNull();
    expect(result.summary).toMatchObject({ drawingRows: 6, rowsImported: 6, rowsSkipped: 1, rowsInReview: 1, mepExcluded: 1 });
    expect(result.review.map((r) => [r.ref, r.missing])).toEqual([['M4', ['Date Submitted']]]);
    expect(result.skipped.filter((s) => s.reason === 'MISSING_MANDATORY').map((s) => s.ref)).toEqual([null]);
    expect(result.warnings.filter((w) => w.code === 'DUPLICATE_REF_REV')).toHaveLength(2);
    expect(result.fileWarnings.map((w) => w.code)).toContain('CATEGORY_NOT_TRACKED');
    expect(new Set(result.records.map((r) => r.rowKey)).size).toBe(6);
  });

  it('maps Code 2 to B, recomputes L / S, and D means Information (E) only in the i125 material logs', () => {
    const { kpis } = kpisOf(profile, rows);
    const last = rows.find((r) => r.submittalRef === 'M1' && r.rev === 1);
    expect(last?.consultantCode).toBe(profile.project === 'i125' ? 'E' : 'D');
    expect(rows.find((r) => r.submittalRef === 'M6')?.consultantCode).toBe('B');
    expect(kpis.revisionStates).toEqual({ L: 5, S: 1, X: 0 });
  });

  it('calculates overdue for the UR record', () => {
    const { evaluated } = kpisOf(profile, rows);
    expect(evaluated.find((e) => e.row.submittalRef === 'M5')?.overdueDays).toBe(18 - profile.suggestedReviewDays.rev0);
  });
});

describe('profile-specific rules', () => {
  const find = (id: string): LegacyProfile => LEGACY_PROFILES.find((p) => p.id === id) as LegacyProfile;

  it('i134 material: MIDP document number goes to Remarks (not when "Not Applicable"), state W forces TR', () => {
    const p = find('legacy-i134-ms-v1');
    const rows = run(p, [
      base('MS-1', 0, { midpDocNo: 'MIDP-77', remarks: 'note' }),
      base('MS-2', 0, { midpDocNo: 'Not Applicable' }),
      base('MS-3', 0, { state: 'W', status: 'Code 2' }),
    ]).records.map((r) => r.data);
    expect(rows.map((r) => r.remarks)).toEqual(['note | MIDP: MIDP-77', null, null]);
    expect(rows.map((r) => r.consultantCode)).toEqual(['B', 'B', 'TR']);
  });

  it('i121 shop drawings: area prefix is Location 1, mansion no. Location 2, type and level Location 3', () => {
    const p = find('legacy-i121-sd-v1');
    const [row] = run(p, [base('R1', 0, { area: 'CA.00', mansionNo: 'V01', typeCode: 'T1', level: 'GFL' })]).records;
    expect([row?.data.location1, row?.data.location2, row?.data.location3]).toEqual(['CA', 'V01', 'T1 / GF']);
  });

  it('i125 shop drawings: first block of an area list is Location 2; i120 level ranges become codes', () => {
    const i125 = run(find('legacy-i125-sd-p08p09-v1'), [base('R1', 0, { package: 'P08', area: 'C001, C002 & C009' })]);
    expect([i125.records[0]?.data.location1, i125.records[0]?.data.location2]).toEqual(['P08', 'C001']);
    const i120 = run(find('legacy-i120-sd-v1'), [base('R1', 0, { zone: 'Podium', level: 'L4 to 20' })]);
    expect(i120.records[0]?.data.location3).toBe('Podium / L04-L20');
  });

  it('category: mapped to the unified Category; an unmapped value stays as typed with UNKNOWN_CATEGORY; a MEP category is excluded', () => {
    const p = find('legacy-i120-sd-v1');
    const mapped = CATEGORIES.i120?.find(([, c]) => c === '1.02 Piling & Foundations')?.[0] ?? '';
    const result = run(p, [
      base('A', 0, { category: mapped }),
      base('B', 0, { category: 'Something else' }),
      base('C', 0, { category: 'Light Fittings' }),
    ]);
    expect(result.records.map((r) => r.data.category)).toEqual(['1.02 Piling & Foundations', 'Something else']);
    expect(result.warnings.filter((w) => w.code === 'UNKNOWN_CATEGORY')).toHaveLength(1);
    expect(result.summary.mepExcluded).toBe(1);
  });

  it('dates: serials, dd-MMM-yy text and invalid values; blank Rev. is 0 with INVALID_REV; unknown status text warns', () => {
    const p = find('legacy-i125-ms-p08p09-v1');
    const result = run(p, [
      base('A', 0, { dateSubmitted: { text: '31-Jul-25' }, rev: null }),
      base('B', 0, { dateReturned: { text: 'soon' }, status: 'Replied by Abdallah' }),
    ]);
    const [a, b] = result.records.map((r) => r.data);
    expect(a?.dateSubmitted).toBe('2025-07-31');
    expect(a?.rev).toBe(0);
    expect(b?.dateReturned).toBeNull();
    expect(result.warnings.map((w) => w.code).sort()).toEqual(['INVALID_DATE', 'INVALID_REV', 'UNKNOWN_STATUS']);
  });
});

describe('rejections', () => {
  const p = LEGACY_PROFILES[0] as LegacyProfile;

  it('a file that is not a workbook, or is too large, is refused with the reason, not imported', () => {
    const notXlsx = importLegacy(new TextEncoder().encode('plain text, not a workbook'), { profileId: p.id, sourceFileId: 'f' });
    expect(notXlsx.rejection?.code).toBe('NOT_XLSX');
    expect(notXlsx.records).toEqual([]);
    const huge = importLegacy(new Uint8Array(MAX_IMPORT_BYTES + 1), { profileId: p.id, sourceFileId: 'f' });
    expect(huge.rejection?.code).toBe('TOO_LARGE');
  });

  it('the profile is always chosen explicitly', () => {
    const bytes = buildLegacyWorkbook(p, []);
    expect(importLegacy(bytes, { profileId: undefined, sourceFileId: 'f' }).rejection?.code).toBe('LEGACY_PROFILE_REQUIRED');
    expect(importLegacy(bytes, { profileId: 'legacy-nope', sourceFileId: 'f' }).rejection?.code).toBe('LEGACY_PROFILE_REQUIRED');
  });

  it('a file of another layout is not recognised; a missing sheet is reported', () => {
    const other = LEGACY_PROFILES.find((q) => q.sheet === p.sheet && q.id !== p.id) ?? LEGACY_PROFILES[1];
    const wrong = buildLegacyWorkbook(other as LegacyProfile, []);
    const result = importLegacy(wrong, { profileId: p.id, sourceFileId: 'f' });
    expect(['LEGACY_PROFILE_NOT_RECOGNISED', 'SHEET_NOT_FOUND']).toContain(result.rejection?.code);
    const missing = importLegacy(buildLegacyWorkbook(LEGACY_PROFILES[7] as LegacyProfile, []), { profileId: p.id, sourceFileId: 'f' });
    expect(missing.rejection?.code).toBe('SHEET_NOT_FOUND');
  });

  it('an empty log (headers only) is accepted with 0 records', () => {
    const result = importLegacy(buildLegacyWorkbook(p, []), { profileId: p.id, sourceFileId: 'f' });
    expect(result.rejection).toBeNull();
    expect(result.summary.rowsImported).toBe(0);
  });
});
