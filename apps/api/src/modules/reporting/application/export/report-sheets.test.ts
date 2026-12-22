import { writeWorkbook } from '@innovo/importer';
import { readExportSheets } from '@innovo/importer/fixtures';
import { describe, expect, it } from 'vitest';
import type { StoredReportVersion } from '../month-report.ports';
import { changeSheet, reportSheets } from './report-sheets';

const report: StoredReportVersion = {
  version: 2,
  trigger: 'RECLOSE',
  reason: 'Typo in the notes',
  text: { technicalIssues: 'Façade brackets late.\nSolved with Rev 2.', actionsTaken: '', impactNotes: 'Five days – recovered.' },
  issues: [
    { id: 'i1', type: 'IMPACT', title: 'Late podium approval', category: 'Late approval', raisedOn: '2026-09-10', closedOn: '2026-09-28', resolution: 'Approved as Rev C.', actionsTaken: null },
  ],
  checklist: [],
  frozenAt: '2026-10-02T08:00:00.000Z',
  frozenById: 'u1',
};

describe('month change sheet', () => {
  it('keeps counts as numbers and the approval rate as a percent cell of the frozen fraction, its change in points', () => {
    const sheet = changeSheet('2026-10', {
      previousMonth: '2026-09',
      figures: [
        { id: 'TOTAL', before: 1200, now: 1234, change: 34 },
        { id: 'OVERDUE', before: 5, now: 2, change: -3 },
        { id: 'APPROVED', before: 7, now: 7, change: 0 },
        { id: 'APPROVAL_RATE', before: 0.8, now: 0.8125, change: 0.0125 },
      ],
    });
    expect(sheet.header).toEqual(['Figure', 'September 2026', 'October 2026', 'Change']);
    expect(sheet.columns?.map((c) => c.kind)).toEqual(['text', 'int', 'int', 'text']);
    expect(sheet.rows).toEqual([
      ['Total', 1200, 1234, '+34'],
      ['Overdue', 5, 2, '–3'],
      ['Approved', 7, 7, 'No change'],
      ['Approval rate', { value: 0.8, kind: 'percent' }, { value: 0.8125, kind: 'percent' }, '+1.3 pts'],
    ]);
  });

  it('shows a dash for a rate there was nothing to compute from', () => {
    const { rows } = changeSheet('2026-10', { previousMonth: '2026-09', figures: [{ id: 'APPROVAL_RATE', before: null, now: 0.5, change: null }] });
    expect(rows).toEqual([['Approval rate', '–', { value: 0.5, kind: 'percent' }, '–']]);
  });
});

describe('written report export', () => {
  it('puts the text and the issues on their own sheets, the issue dates as real dates', () => {
    const [text, issues] = reportSheets(report);
    expect(text?.rows).toHaveLength(3);
    expect(issues?.rows[0]).toEqual([
      'Late podium approval', 'Impact', 'Late approval', new Date('2026-09-10T00:00:00.000Z'), new Date('2026-09-28T00:00:00.000Z'),
      'Approved as Rev C.', null,
    ]);
    expect(issues?.columns?.map((c) => c.kind)).toEqual(['longText', 'text', 'text', 'date', 'date', 'longText', 'longText']);
  });

  it('keeps a formula-looking issue text as text in the file (apostrophe), the written notes unchanged', async () => {
    const formula = '=HYPERLINK("http://x","Open")';
    const [first] = report.issues;
    if (first === undefined) throw new Error('the sample report has an issue');
    const issue = { ...first, title: formula, resolution: '+1 day' };
    const sheets = reportSheets({ ...report, text: { ...report.text, actionsTaken: '- chased the consultant' }, issues: [issue] });
    const read = await readExportSheets(await writeWorkbook(sheets, { createdAt: new Date('2026-10-02T08:00:00Z'), timeZone: 'Asia/Dubai' }));
    const cells = (name: string) => read.find((s) => s.name === name)?.rows.flat() ?? [];
    expect(cells('Issues of the month')).toEqual(expect.arrayContaining([`'${formula}`, "'+1 day"]));
    expect(cells('Issues of the month')).not.toContain(formula);
    expect(cells('Written report')).toContain('- chased the consultant');
  });
});
