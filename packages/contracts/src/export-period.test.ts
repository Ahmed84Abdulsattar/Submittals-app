import { describe, expect, it } from 'vitest';
import { correctionExportQueryFromParams } from './correction';
import { correctionExportFileName, exportPeriodLabel, submittalExportFileName } from './export-period';
import { exportQueryFromParams } from './submittal-query';

const parse = (query: string) => exportQueryFromParams(new URLSearchParams(query));
const issuesOf = (result: ReturnType<typeof parse>) =>
  result.success ? [] : result.error.issues.map((i) => i.path.join('.'));

describe('export period (ADR-0031)', () => {
  it('takes the whole project, one month or a range of whole months, with the other filters as the list', () => {
    expect(parse('logType=MS&status=B').success).toBe(true);
    expect(parse('fromMonth=2026-03&toMonth=2026-03').success).toBe(true);
    const range = parse('logType=SD&fromMonth=2026-01&toMonth=2026-03&q=ARC&sort=-dateSubmitted');
    expect(range.success && range.data).toMatchObject({ logType: 'SD', fromMonth: '2026-01', toMonth: '2026-03', q: 'ARC' });
  });

  it('refuses one month without the other, a range backwards, a bad month and days', () => {
    expect(issuesOf(parse('fromMonth=2026-01'))).toEqual(['toMonth']);
    expect(issuesOf(parse('toMonth=2026-01'))).toEqual(['fromMonth']);
    expect(issuesOf(parse('fromMonth=2026-03&toMonth=2026-01'))).toEqual(['toMonth']);
    expect(parse('fromMonth=2026-13&toMonth=2026-13').success).toBe(false);
    expect(parse('from=2026-01-01&to=2026-01-31').success).toBe(false);
  });

  it('applies the same period rule to the corrections export', () => {
    expect(correctionExportQueryFromParams(new URLSearchParams('status=ACTIVE&fromMonth=2026-01&toMonth=2026-02')).success).toBe(true);
    expect(correctionExportQueryFromParams(new URLSearchParams('fromMonth=2026-02&toMonth=2026-01')).success).toBe(false);
    expect(correctionExportQueryFromParams(new URLSearchParams('projectIds=p1')).success).toBe(false);
  });

  it('names the file after the project, the log and the period', () => {
    expect(exportPeriodLabel({})).toBe('all');
    expect(submittalExportFileName('i128', 'SD', { fromMonth: '2026-01', toMonth: '2026-03' })).toBe('i128-SD-2026-01_to_2026-03.xlsx');
    expect(submittalExportFileName('i128', 'SD', {})).toBe('i128-SD-all.xlsx');
    expect(submittalExportFileName('i128', 'MS', { fromMonth: '2026-02', toMonth: '2026-02' })).toBe('i128-MS-2026-02.xlsx');
    expect(correctionExportFileName('i128', undefined, {})).toBe('i128-corrections-all.xlsx');
    expect(correctionExportFileName('i128', 'AB', { fromMonth: '2026-01', toMonth: '2026-02' })).toBe('i128-AB-corrections-2026-01_to_2026-02.xlsx');
  });
});
