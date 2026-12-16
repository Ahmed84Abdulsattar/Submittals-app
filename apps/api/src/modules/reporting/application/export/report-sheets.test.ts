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
  it('keeps counts as numbers and shows the approval rate in percent, its change in points', () => {
    const sheet = changeSheet('2026-10', {
      previousMonth: '2026-09',
      figures: [
        { id: 'TOTAL', before: 1200, now: 1234, change: 34 },
        { id: 'OVERDUE', before: 5, now: 2, change: -3 },
        { id: 'APPROVED', before: 7, now: 7, change: 0 },
        { id: 'APPROVAL_RATE', before: 0.8, now: 0.8125, change: 0.0125 },
      ],
    });
    expect(sheet.header).toEqual(['Figure', '2026-09', '2026-10', 'Change']);
    expect(sheet.rows).toEqual([
      ['Total', 1200, 1234, '+34'],
      ['Overdue', 5, 2, '–3'],
      ['Approved', 7, 7, 'No change'],
      ['Approval rate', '80.0%', '81.3%', '+1.3 pts'],
    ]);
  });

  it('shows a dash for a rate there was nothing to compute from', () => {
    const { rows } = changeSheet('2026-10', { previousMonth: '2026-09', figures: [{ id: 'APPROVAL_RATE', before: null, now: 0.5, change: null }] });
    expect(rows).toEqual([['Approval rate', '–', '50.0%', '–']]);
  });
});

describe('written report export', () => {
  it('puts the text and the issues on their own sheets', () => {
    const [text, issues] = reportSheets(report);
    expect(text?.rows).toHaveLength(3);
    expect(issues?.rows[0]).toEqual(['Late podium approval', 'Impact', 'Late approval', '2026-09-10', '2026-09-28', 'Approved as Rev C.', '']);
  });
});
