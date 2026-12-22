import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { buildLegacyWorkbook } from '../../fixtures/build-legacy';
import { isoToSerial } from '../../unified/write-workbook';
import { LEGACY_PROFILES } from '../profiles';
import { importLegacyAuto } from './import-generic';

type Cell = string | number | null;

function book(sheets: readonly { name: string; rows: readonly (readonly Cell[])[] }[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows.map((r) => [...r])), s.name);
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

const run = (bytes: Uint8Array, logType: 'SD' | 'MS') => importLegacyAuto(bytes, { sourceFileId: 'f', projectCode: 'any', logType, mapping: null });
const header = ['Submittal Reference No', 'Rev', 'Material Description', 'Date Submitted', 'Reply Date'];
const row = ['T-1', 0, 'Sand', isoToSerial('2026-08-01'), isoToSerial('2026-08-09')];

describe('generic legacy import: ties and the log type', () => {
  it('sends two equally good status columns to the mapping step instead of taking the leftmost', () => {
    const outcome = run(book([{ name: 'Log', rows: [[...header, 'Consultant Code', 'Review Status'], [...row, 'A', 'B']] }]), 'MS');
    if (outcome.kind !== 'mapping-required') throw new TypeError(`expected mapping-required, got ${outcome.kind}`);
    expect(outcome.detection.missing).toEqual(['status']);
    expect(outcome.detection.proposed?.columns.status).toBe('Consultant Code');
  });

  it('a tie on an optional field keeps the leftmost column', () => {
    const outcome = run(book([{ name: 'Log', rows: [[...header, 'Consultant Code', 'Remarks', 'Comments'], [...row, 'A', 'first', 'second']] }]), 'MS');
    if (outcome.kind !== 'imported') throw new TypeError(`expected an import, got ${outcome.kind}`);
    expect(outcome.result.records[0]?.data.remarks).toBe('first');
  });

  it('sends two sheets that fit equally well to the mapping step', () => {
    const rows = [[...header, 'Consultant Code'], [...row, 'A']];
    const outcome = run(book([{ name: 'Log A', rows }, { name: 'Log B', rows }]), 'MS');
    if (outcome.kind !== 'mapping-required') throw new TypeError(`expected mapping-required, got ${outcome.kind}`);
    expect(outcome.detection.sheets.map((s) => s.sheet)).toEqual(['Log A', 'Log B']);
  });

  it('warns when the columns point to the other log type, and not otherwise', () => {
    const drawings = book([
      {
        name: 'Register',
        rows: [
          ['SD Ref No', 'Revision', 'Drawing No', 'Drawing Title', 'Title', 'Category', 'Submitted Date', 'Date Of Reply', 'Review Status'],
          ['SD-1', 0, 'A-01', 'Plan', 'Plans', 'Architecture', isoToSerial('2026-08-01'), isoToSerial('2026-08-12'), 'A'],
        ],
      },
    ]);
    const asMaterial = run(drawings, 'MS');
    if (asMaterial.kind !== 'imported') throw new TypeError(`expected an import, got ${asMaterial.kind}`);
    expect(asMaterial.result.fileWarnings.map((w) => w.code)).toContain('LOG_TYPE_MISMATCH');
    expect(asMaterial.result.fileWarnings.find((w) => w.code === 'LOG_TYPE_MISMATCH')?.message).toBe(
      'The columns of this file look like a Shop Drawing log, not a Material log',
    );
    const asDrawings = run(drawings, 'SD');
    if (asDrawings.kind !== 'imported') throw new TypeError(`expected an import, got ${asDrawings.kind}`);
    expect(asDrawings.result.fileWarnings.map((w) => w.code)).not.toContain('LOG_TYPE_MISMATCH');
  });

  it('refuses a file that names another project, and reads one that names this project', () => {
    const named = (code: string) => book([{ name: 'Log', rows: [['Project Code', code], [...header, 'Consultant Code'], [...row, 'A']] }]);
    expect(run(named('i500'), 'MS')).toMatchObject({ kind: 'rejected', rejection: { code: 'PROJECT_CODE_MISMATCH', message: 'This file belongs to project i500, not any' } });
    expect(run(named('ANY'), 'MS').kind).toBe('imported');
  });

  it('reads the same records whatever the order of the columns', () => {
    const head = [...header, 'Consultant Code', 'Remarks'];
    const data = [...row, 'B', 'ok'];
    const order = [5, 2, 0, 6, 4, 1, 3];
    const shuffled = book([{ name: 'Log', rows: [order.map((i) => head[i] ?? null), order.map((i) => data[i] ?? null)] }]);
    const plain = run(book([{ name: 'Log', rows: [head, data] }]), 'MS');
    const moved = run(shuffled, 'MS');
    if (plain.kind !== 'imported' || moved.kind !== 'imported') throw new TypeError('expected two imports');
    expect(moved.result.records.map((r) => r.data)).toEqual(plain.result.records.map((r) => r.data));
  });

  it('re-detects each built-in profile file without its profile: the required fields land on the same headers', () => {
    for (const profile of LEGACY_PROFILES) {
      const outcome = run(buildLegacyWorkbook(profile, []), profile.logType);
      const mapping = outcome.kind === 'imported' ? outcome.mapping : outcome.kind === 'mapping-required' ? outcome.detection.proposed : null;
      expect(mapping, profile.id).not.toBeNull();
      expect(mapping?.headerRow, profile.id).toBe(profile.headerRow);
      for (const [field, text] of Object.entries(profile.headers)) {
        if (field === 'dateReturned') continue;
        expect(mapping?.columns[field as keyof typeof profile.headers], `${profile.id} ${field}`).toBe(text);
      }
    }
  });
});
