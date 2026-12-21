import { describe, expect, it } from 'vitest';
import { exportMeta, filtersText, monthName, periodText, registerTitle } from './export-meta';
import { correctionFiltersText } from './list-corrections';

describe('the lines above an exported table', () => {
  it('names the register by project code and log', () => {
    expect(registerTitle('i128', 'SD')).toBe('i128 · Shop Drawings register');
    expect(registerTitle('i128', 'MS')).toBe('i128 · Materials register');
    expect(registerTitle('i128', 'AB')).toBe('i128 · As Built register');
  });

  it('writes the period as the whole project, one month or a range of months', () => {
    expect(periodText({})).toBe('Whole project');
    expect(periodText({ fromMonth: '2026-09', toMonth: '2026-09' })).toBe('Sep 2026');
    expect(periodText({ fromMonth: '2026-01', toMonth: '2026-03' })).toBe('Jan 2026 – Mar 2026');
    expect(monthName('2026-12')).toBe('Dec 2026');
  });

  it('lists the filters applied in words, or None', () => {
    expect(filtersText({})).toBe('None');
    expect(filtersText({ discipline: [], q: '  ' })).toBe('None');
    expect(
      filtersText({
        discipline: ['AR', 'ST'],
        status: ['C', 'D'],
        revisionState: ['L'],
        overdue: true,
        overdueMin: 7,
        overdueMax: 30,
        lookAhead: 'RETURN_14',
        includeRetired: true,
        q: 'door',
      }),
    ).toBe(
      'Discipline: AR, ST; Status: C, D; Latest / Superseded: L; Overdue only; Overdue days: 7 to 30; ' +
        'Due back in the next 14 days; Including retired legacy rows; Search: "door"',
    );
    expect(filtersText({ overdueMin: 5 })).toBe('Overdue days: at least 5');
    expect(filtersText({ rejectedTwice: true, lateVsPlan: true })).toBe('Rejected twice or more; Late vs plan');
  });

  it('lists the correction filters with the state names and the template column title', () => {
    expect(correctionFiltersText({})).toBe('None');
    expect(correctionFiltersText({ status: ['CONFLICT', 'ACTIVE'], logType: 'SD', field: 'dateSubmitted' })).toBe(
      'State: Conflict, In force; Field: Date Submitted',
    );
    expect(correctionFiltersText({ field: 'dateSubmitted' })).toBe('Field: dateSubmitted');
  });

  it('gives the export and Excel times as dates, and says when the log has no file', () => {
    const exportedAt = new Date('2026-12-18T05:30:00.000Z');
    const project = { code: 'i128', name: 'Tower A' };
    expect(exportMeta({ project, logType: 'SD', period: 'Whole project', filters: 'None', exportedAt, lastSavedAt: null })).toEqual([
      { label: 'Project', value: 'i128 – Tower A' },
      { label: 'Log', value: 'Shop Drawings' },
      { label: 'Period', value: 'Whole project' },
      { label: 'Filters applied', value: 'None' },
      { label: 'Exported', value: exportedAt },
      { label: 'Excel last saved', value: 'No file in use' },
    ]);
    const details = [{ label: 'Version', value: '2 (re-closed)' }];
    expect(exportMeta({ project, period: 'October 2026', details, exportedAt }).map((l) => l.label)).toEqual([
      'Project',
      'Period',
      'Version',
      'Exported',
    ]);
  });
});
