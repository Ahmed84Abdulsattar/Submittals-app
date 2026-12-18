import { describe, expect, it } from 'vitest';
import { statusDescriptor } from '@/shared/project';
import { exportFileName } from './export-file-name';
import { formatDate, formatValue, titleOf } from './labels';
import { buildRegisterParams, hasActiveFilters, parseRegisterParams } from './url-state';
import { project, row } from '../test/harness';

describe('url state', () => {
  it('round-trips filters, sort, page and the open row', () => {
    const params = new URLSearchParams('status=B,UR&q=door&sort=-dateSubmitted&page=3&open=s1');
    const state = parseRegisterParams(params);
    expect(state).toEqual({
      query: { logType: 'SD', status: ['B', 'UR'], q: 'door', sort: { field: 'dateSubmitted', direction: 'desc' }, page: 3 },
      openId: 's1',
    });
    expect(buildRegisterParams(new URLSearchParams(), state).toString()).toBe(
      'status=B%2CUR&q=door&sort=-dateSubmitted&page=3&open=s1',
    );
  });

  it('leaves params it does not own alone and drops default values', () => {
    const next = buildRegisterParams(new URLSearchParams('project=p2&page=4'), {
      query: { logType: 'SD', page: 1, pageSize: 50 },
      openId: null,
    });
    expect(next.toString()).toBe('project=p2');
  });

  it('falls back to defaults for an invalid URL', () => {
    expect(parseRegisterParams(new URLSearchParams('sort=nonsense&page=abc')).query).toEqual({ logType: 'SD' });
    expect(hasActiveFilters({ logType: 'SD', page: 2 })).toBe(false);
    expect(hasActiveFilters({ logType: 'MS' })).toBe(false);
    expect(hasActiveFilters({ logType: 'MS', status: ['B'] })).toBe(true);
  });

  it('keeps the filters beside a bad parameter', () => {
    const read = (link: string) => parseRegisterParams(new URLSearchParams(link)).query;
    expect(read('status=B&discipline=ARC&page=abc&sort=nonsense&overdue=perhaps')).toEqual({ logType: 'SD', status: ['B'], discipline: ['ARC'] });
    expect(read('status=B&overdueMin=30&overdueMax=10')).toEqual({ logType: 'SD', status: ['B'] });
    expect(read('from=2026-01-01&to=2026-02-40')).toEqual({ logType: 'SD', from: '2026-01-01' });
    expect(read('logType=MS&revisionState=Q&q=door')).toEqual({ logType: 'MS', q: 'door' });
  });

  it('always lists one log: Shop Drawings by default, kept out of the URL (D40)', () => {
    expect(parseRegisterParams(new URLSearchParams('logType=MS,SD')).query).toEqual({ logType: 'MS' });
    expect(parseRegisterParams(new URLSearchParams('logType=MS&location1=Tower&status=B')).query).toEqual({
      logType: 'MS',
      status: ['B'],
    });
    const write = (log: 'SD' | 'MS') =>
      buildRegisterParams(new URLSearchParams(), { query: { logType: log }, openId: null }).toString();
    expect(write('SD')).toBe('');
    expect(write('MS')).toBe('logType=MS');
  });
});

describe('labels', () => {
  it('formats dates in UK order with fixed month names', () => {
    expect(formatDate('2026-09-01')).toBe('1 Sep 2026');
    expect(formatDate(null)).toBe('-');
  });

  it('shows values as the API sent them, a dash when missing', () => {
    expect(formatValue(12)).toBe('12');
    expect(formatValue(0)).toBe('0');
    expect(formatValue(-3)).toBe('-3');
    expect(formatValue(null)).toBe('-');
    expect(titleOf(row({ title: null }))).toBe('-');
  });

  it('builds status descriptors from the project code list', () => {
    expect(statusDescriptor(project, 'C')).toEqual({ code: 'C', label: 'Revise and Resubmit', tone: 'rejected' });
    expect(statusDescriptor(project, null).tone).toBe('neutral');
    expect(statusDescriptor(project, 'TR').tone).toBe('neutral');
  });

  it('names the export file after the project, the log and the date', () => {
    expect(exportFileName('i128', 'MS', new Date('2026-10-15T10:00:00Z'))).toBe('submittals-i128-ms-2026-10-15.xlsx');
  });
});
