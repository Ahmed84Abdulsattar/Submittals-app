import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { isoToSerial } from '../../unified/write-workbook';
import { importLegacyAuto, type LegacyAutoResult } from './import-generic';
import type { LegacyMapping } from './mapping';

type Cell = string | number | null;
type Sheet = { readonly name: string; readonly rows: readonly (readonly Cell[])[] };

function book(sheets: readonly Sheet[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(s.rows.map((r) => [...r])), s.name);
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}
const d = (iso: string): number => isoToSerial(iso);
const run = (bytes: Uint8Array, logType: 'SD' | 'MS', mapping: LegacyMapping | null = null): LegacyAutoResult =>
  importLegacyAuto(bytes, { sourceFileId: 'f1', projectCode: 'i777', logType, mapping });

/** Material log: a cover sheet first, headers on row 7 under a title block, renamed headers, extra columns, MEP and W rows. */
const MS_AUTO = book([
  { name: 'Cover', rows: [['Project i777 - Material submittals'], ['Prepared by'], ['Contents']] },
  {
    name: 'Material Log',
    rows: [
      ['Material Submittal Log'], ['Project: i777'], [null], [null], [null], [null],
      ['No.', 'Submittal Reference No', 'Rev', 'Contractor', 'Material Description', 'Manufacturer', 'Discipline', 'Date Submitted', 'Reply Date', 'Consultant Code', 'Comments', 'Internal note'],
      [1, 'MAT-001', 0, 'Acme', 'Cement', 'Mfg A', 'Civil', d('2026-08-01'), d('2026-08-20'), 'Reviewed', 'ok', 'x'],
      [2, 'MAT-001', 1, 'Acme', 'Cement', 'Mfg A', 'Civil', d('2026-09-01'), null, null, null, null],
      [3, 'MAT-002', 0, 'Beta', 'Pipes', 'Mfg B', 'Structure', d('2026-08-05'), d('2026-08-25'), 'FYI', null, null],
      [4, 'MAT-003', 0, 'Beta', 'Cable', 'Mfg C', 'MEP', d('2026-08-06'), d('2026-08-26'), 'A', null, null],
      [5, 'MAT-004', 0, 'Gamma', 'Tiles', 'Mfg D', 'Architecture', d('2026-08-07'), d('2026-08-27'), 'W', null, null],
    ],
  },
]);

/** Shop drawings: header on row 3, other wording, two drawing rows of one Ref. + Rev. that combine into one submittal. */
const SD_AUTO = book([
  {
    name: 'Register',
    rows: [
      ['Shop drawing register'], [null],
      ['SD Ref No', 'Revision', 'Drawing No', 'Drawing Title', 'Title', 'Subcontractor', 'Category', 'Submitted Date', 'Date Of Reply', 'Review Status'],
      ['SD-001', 0, 'A-01', 'Plan L1', 'Floor plans', 'Acme', 'Architecture', d('2026-08-01'), d('2026-08-12'), 'A'],
      ['SD-001', 0, 'A-02', 'Plan L2', 'Floor plans', 'Acme', 'Architecture', d('2026-08-01'), d('2026-08-12'), 'A'],
      ['SD-002', 0, 'S-01', 'Slab', 'Slab layout', 'Beta', 'Structure', d('2026-08-03'), null, null],
    ],
  },
]);

/** Headers unlike anything known: nothing can be detected. */
const ODD = book([
  {
    name: 'Sheet1',
    rows: [
      ['Doc #', 'Issue', 'Description', 'Sent', 'Back', 'Outcome'],
      ['X-1', 0, 'Bricks', d('2026-08-01'), d('2026-08-10'), 'B'],
      ['X-2', 1, 'Blocks', d('2026-08-02'), null, null],
    ],
  },
]);

/** Almost recognisable: everything but the status column, which is called "Outcome". */
const PARTIAL = book([
  {
    name: 'Log',
    rows: [
      ['Submittal Ref No', 'Rev', 'Material Description', 'Date Submitted', 'Date Returned', 'Outcome'],
      ['P-1', 0, 'Paint', d('2026-08-01'), d('2026-08-10'), 'C'],
    ],
  },
]);

describe('generic legacy import: the layout is detected', () => {
  it('finds the data sheet among two, the header row under the title block, and imports with the legacy rules', () => {
    const outcome = run(MS_AUTO, 'MS');
    if (outcome.kind !== 'imported') throw new TypeError(`expected an import, got ${outcome.kind}`);
    expect(outcome.detected).toBe(true);
    expect(outcome.mapping).toMatchObject({ sheet: 'Material Log', headerRow: 7, logType: 'MS' });
    expect(outcome.mapping.columns).toMatchObject({ submittalRef: 'Submittal Reference No', dateReturned: 'Reply Date', status: 'Consultant Code' });
    const { records, summary } = outcome.result;
    expect(summary).toMatchObject({ mepExcluded: 1, rowsImported: 4 });
    expect(records.map((r) => `${r.data.submittalRef}:${r.data.rev}:${r.data.consultantCode}`)).toEqual([
      'MAT-001:0:B', 'MAT-001:1:null', 'MAT-002:0:E', 'MAT-004:0:TR',
    ]);
    expect(records.every((r) => r.data.source === 'LEGACY' && r.data.overdueSource === 'CALCULATED')).toBe(true);
    expect(records[0]?.data).toMatchObject({ subcontractor: 'Acme', materialDescription: 'Cement', manufacturer: 'Mfg A', remarks: 'ok' });
  });

  it('D33: an undated row with a Ref is held for review (drawing rows combined); only a row without a Ref is skipped', () => {
    const undated = book([{
      name: 'Register',
      rows: [
        ['SD Ref No', 'Revision', 'Drawing No', 'Drawing Title', 'Title', 'Category', 'Submitted Date', 'Date Of Reply', 'Review Status'],
        ['SD-001', 0, 'A-01', 'Plan L1', 'Floor plans', 'Architecture', d('2026-08-01'), d('2026-08-12'), 'A'],
        ['SD-002', 0, 'A-02', 'Plan L2', 'Floor plans', 'Architecture', null, null, null],
        ['SD-002', 0, 'A-03', 'Plan L3', 'Floor plans', 'Architecture', null, null, null],
        ['SD-001', 0, 'A-05', 'Plan L5', 'Floor plans', 'Architecture', null, null, null],
        [null, 0, 'A-04', 'Plan L4', 'Floor plans', 'Architecture', d('2026-08-01'), null, null],
      ],
    }]);
    const outcome = run(undated, 'SD');
    if (outcome.kind !== 'imported') throw new TypeError(`expected an import, got ${outcome.kind}`);
    const { records, review, skipped, summary } = outcome.result;
    expect(records.map((r) => [r.data.submittalRef, r.data.sheetCount, r.data.dateSubmitted])).toEqual([['SD-001', 2, '2026-08-01']]);
    expect(review.map((r) => [r.ref, r.row, r.missing, r.data.sheetCount])).toEqual([['SD-002', 3, ['Date Submitted'], 2]]);
    expect(skipped.map((s) => [s.reason, s.ref])).toEqual([['MISSING_MANDATORY', null]]);
    expect(summary).toMatchObject({ drawingRows: 2, rowsImported: 1, rowsSkipped: 1, rowsInReview: 1, reviewSourceRows: 2 });
  });

  it('gives the first five data rows as trimmed text aligned to the columns (for the mapping screen)', () => {
    const outcome = run(PARTIAL, 'MS');
    if (outcome.kind !== 'mapping-required') throw new TypeError('expected mapping-required');
    const sheet = outcome.detection.sheets[0];
    expect(sheet?.sampleRows[0]?.slice(0, 3)).toEqual(['P-1', '0', 'Paint']);
    expect(sheet?.sampleRows[0]).toHaveLength(6);
    expect(sheet?.sampleRows).toHaveLength(1);
  });

  it('detects a Shop Drawing log with renamed headers and combines the drawing rows per Ref. + Rev.', () => {
    const outcome = run(SD_AUTO, 'SD');
    if (outcome.kind !== 'imported') throw new TypeError(`expected an import, got ${outcome.kind}`);
    expect(outcome.mapping).toMatchObject({ sheet: 'Register', headerRow: 3, logType: 'SD' });
    const { records } = outcome.result;
    expect(records.map((r) => `${r.data.submittalRef}:${r.data.drawings.length}`)).toEqual(['SD-001:2', 'SD-002:1']);
    expect(records[0]?.data).toMatchObject({ category: 'Architecture', title: 'Floor plans', consultantCode: 'A' });
    expect(outcome.result.fileWarnings.map((w) => w.code)).not.toContain('CATEGORY_NOT_TRACKED');
  });
});

describe('generic legacy import: the mapping is required', () => {
  it('returns the detection and writes nothing when the headers are unknown', () => {
    const outcome = run(ODD, 'MS');
    expect(outcome).toMatchObject({ kind: 'mapping-required', detection: { sheets: [], proposed: null } });
  });

  it('proposes what it found and names what is missing when only some required fields are recognised', () => {
    const outcome = run(PARTIAL, 'MS');
    if (outcome.kind !== 'mapping-required') throw new TypeError(`expected mapping-required, got ${outcome.kind}`);
    expect(outcome.detection.missing).toEqual(['status']);
    expect(outcome.detection.proposed).toMatchObject({ sheet: 'Log', headerRow: 1, columns: { submittalRef: 'Submittal Ref No' } });
  });

  it('imports with the confirmed mapping, also for headers no synonym knows', () => {
    const mapping: LegacyMapping = {
      sheet: 'Sheet1', headerRow: 1, logType: 'MS',
      columns: { submittalRef: 'Doc #', rev: 'Issue', materialDescription: 'Description', dateSubmitted: 'Sent', dateReturned: 'Back', status: 'Outcome' },
    };
    const outcome = run(ODD, 'MS', mapping);
    if (outcome.kind !== 'imported') throw new TypeError(`expected an import, got ${outcome.kind}`);
    expect(outcome.detected).toBe(false);
    expect(outcome.result.records.map((r) => `${r.data.submittalRef}:${r.data.rev}:${r.data.consultantCode}`)).toEqual(['X-1:0:B', 'X-2:1:null']);
  });

  it('completes a partial detection with the admin\'s status column', () => {
    const first = run(PARTIAL, 'MS');
    if (first.kind !== 'mapping-required' || first.detection.proposed === null) throw new TypeError('expected a proposal');
    const mapping: LegacyMapping = { ...first.detection.proposed, columns: { ...first.detection.proposed.columns, status: 'Outcome' } };
    const outcome = run(PARTIAL, 'MS', mapping);
    if (outcome.kind !== 'imported') throw new TypeError(`expected an import, got ${outcome.kind}`);
    expect(outcome.result.records[0]?.data.consultantCode).toBe('C');
  });

  it('rejects a mapping that names a header the file does not have, or lacks a required field', () => {
    const ghost = run(ODD, 'MS', { sheet: 'Sheet1', headerRow: 1, logType: 'MS', columns: { submittalRef: 'Doc #', status: 'Nope' } });
    expect(ghost).toMatchObject({ kind: 'rejected', rejection: { code: 'LEGACY_MAPPING_INVALID', names: ['Nope'] } });
    const short = run(ODD, 'MS', { sheet: 'Sheet1', headerRow: 1, logType: 'MS', columns: { submittalRef: 'Doc #', rev: 'Issue' } });
    expect(short).toMatchObject({ kind: 'rejected', rejection: { code: 'LEGACY_MAPPING_INVALID' } });
    const sheet = run(ODD, 'MS', { sheet: 'Missing', headerRow: 1, logType: 'MS', columns: {} });
    expect(sheet).toMatchObject({ kind: 'rejected', rejection: { code: 'LEGACY_MAPPING_INVALID' } });
  });

  it('a saved mapping survives an inserted column (it names headers, not letters)', () => {
    const mapping: LegacyMapping = {
      sheet: 'Sheet1', headerRow: 1, logType: 'MS',
      columns: { submittalRef: 'Doc #', rev: 'Issue', materialDescription: 'Description', dateSubmitted: 'Sent', dateReturned: 'Back', status: 'Outcome' },
    };
    const shifted = book([
      {
        name: 'Sheet1',
        rows: [
          ['New', 'Doc #', 'Issue', 'Description', 'Sent', 'Back', 'Outcome'],
          ['?', 'X-9', 0, 'Sand', d('2026-08-01'), d('2026-08-10'), 'A'],
        ],
      },
    ]);
    const outcome = run(shifted, 'MS', mapping);
    if (outcome.kind !== 'imported') throw new TypeError(`expected an import, got ${outcome.kind}`);
    expect(outcome.result.records.map((r) => r.data.submittalRef)).toEqual(['X-9']);
  });

  it('rejects a file that is not a workbook', () => {
    expect(run(new TextEncoder().encode('nope'), 'MS')).toMatchObject({ kind: 'rejected', rejection: { code: 'NOT_XLSX' } });
  });
});
