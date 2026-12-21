import { describe, expect, it } from 'vitest';
import { columnTitleOf, correctionsSheet, type CorrectionLine } from './corrections-sheet';
import { readExportSheets } from './fixtures/exported-workbook';
import { writeWorkbook } from './write-sheets';

const line: CorrectionLine = {
  projectId: 'p1', rowIdentity: { logType: 'MS', submittalRef: 'MS-ARC-001', rev: 1 }, sheet: 'MS Log', rowNumber: 14, field: 'workflowRef',
  excelValue: null, correctedValue: 'WF-12', conflictExcelValue: null, reason: 'Typed in the wrong row', status: 'ACTIVE',
  createdBy: { name: 'Test User' }, createdAt: '2026-12-17T08:30:15.000Z', resolvedBy: null, resolvedAt: null, resolutionReason: null,
};

describe('the corrections export', () => {
  it('names a field by its column title in the template of its log', () => {
    expect(columnTitleOf('SD', 'workflowRef')).toBe('Workflow Ref.');
    expect(columnTitleOf('MS', 'workflowRef')).toBe('Aconex / Workflow Ref.');
    expect(columnTitleOf('AB', 'unknown')).toBe('unknown');
  });

  it('writes one line per correction under as many titles', () => {
    const sheet = correctionsSheet([line], () => 'i128');
    expect(sheet.rows[0]).toHaveLength(sheet.header.length);
    expect(sheet.rows[0]?.slice(0, 14)).toEqual([
      'i128', 'MS', 'MS-ARC-001', 1, 'Aconex / Workflow Ref.', null, 'WF-12', null, 'Typed in the wrong row', 'In force',
      'Test User', '2026-12-17T08:30:15.000Z', 'MS Log', 14,
    ]);
  });
});

describe('the corrections export as written', () => {
  it('shows the correction times in the business time zone, as real date-times', async () => {
    const bytes = await writeWorkbook([correctionsSheet([line], () => 'i128')], { timeZone: 'Asia/Dubai' });
    const [sheet] = await readExportSheets(bytes);
    const at = sheet?.header.indexOf('Corrected at') ?? -1;
    expect(sheet?.rows[0]?.[at]).toEqual(new Date('2026-12-17T12:30:15.000Z'));
  });
});
