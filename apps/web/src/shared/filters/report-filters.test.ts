import { describe, expect, it } from 'vitest';
import {
  activeFilterCount,
  buildReportParams,
  isMaterialOnly,
  logTypeFromParams,
  normaliseFilters,
  parseReportFilters,
  projectFilters,
} from './report-filters';
import { filterChips, panelFilterCount } from './filter-chips';

describe('report filters in the URL', () => {
  it('reads every filter and ignores parameters it does not own', () => {
    const params = new URLSearchParams('project=p1&logType=MS&discipline=ARC,MEP&from=2026-01-01&to=2026-02-01&page=3');
    expect(parseReportFilters(params)).toEqual({
      projectIds: ['p1'],
      logType: 'MS',
      discipline: ['ARC', 'MEP'],
      from: '2026-01-01',
      to: '2026-02-01',
    });
  });

  it('always shows one log: Shop Drawings by default, the first of an old "both logs" link (D40)', () => {
    expect(parseReportFilters(new URLSearchParams(''))).toEqual({ logType: 'SD' });
    expect(parseReportFilters(new URLSearchParams('logType=AB'))).toEqual({ logType: 'AB' });
    expect(parseReportFilters(new URLSearchParams('logType=MS,SD'))).toEqual({ logType: 'MS' });
    expect(logTypeFromParams(new URLSearchParams('logType=XX'))).toBe('SD');
  });

  it('ignores values the contract rejects instead of failing the screen', () => {
    expect(parseReportFilters(new URLSearchParams('logType=XX&category=Doors'))).toEqual({ logType: 'SD', category: ['Doors'] });
    expect(parseReportFilters(new URLSearchParams('logType=MS&from=2026-03-01&to=2026-01-01'))).toEqual({ logType: 'MS' });
  });

  it('drops only the parameter that is wrong, never the other filters', () => {
    const link = 'discipline=ARC&from=2026-13-40&to=2026-02-01&category=Doors';
    expect(parseReportFilters(new URLSearchParams(link))).toEqual({ logType: 'SD', discipline: ['ARC'], to: '2026-02-01', category: ['Doors'] });
    // A range the wrong way round is no range.
    expect(parseReportFilters(new URLSearchParams('discipline=ARC&from=2026-03-01&to=2026-01-01'))).toEqual({ logType: 'SD', discipline: ['ARC'] });
  });

  it('drops Location 2 for the Material log only (As Built has the Shop Drawing columns)', () => {
    const filters = parseReportFilters(new URLSearchParams('logType=MS&location2=Block%20A'));
    expect(filters).toEqual({ logType: 'MS' });
    expect(isMaterialOnly(filters)).toBe(true);
    expect(normaliseFilters({ logType: 'AB', location2: ['Block A'] })).toEqual({ logType: 'AB', location2: ['Block A'] });
  });

  it('writes the filters, leaves the default log out and keeps the parameters it does not own', () => {
    const next = buildReportParams(new URLSearchParams('project=p1&logType=MS&page=2'), {
      logType: 'SD',
      discipline: ['ARC'],
      subcontractor: [],
    });
    expect(next.get('project')).toBe('p1');
    expect(next.get('page')).toBe('2');
    expect(next.get('discipline')).toBe('ARC');
    expect(next.has('logType')).toBe(false);
    expect(next.has('subcontractor')).toBe(false);
    expect(buildReportParams(new URLSearchParams(), { logType: 'AB' }).get('logType')).toBe('AB');
  });

  it('reads the project of an old link (`projectIds`) and writes it as `project`', () => {
    expect(parseReportFilters(new URLSearchParams('projectIds=p2')).projectIds).toEqual(['p2']);
    expect(parseReportFilters(new URLSearchParams('project=p1&projectIds=p2')).projectIds).toEqual(['p1']);
    const next = buildReportParams(new URLSearchParams('projectIds=p2'), { logType: 'SD', projectIds: ['p2'] });
    expect(next.toString()).toBe('project=p2');
  });

  it('leaves the project in the URL when the filters name none (the scope bar chooses it)', () => {
    const next = buildReportParams(new URLSearchParams('project=p1&discipline=ARC'), { logType: 'MS' });
    expect(next.get('project')).toBe('p1');
    expect(next.has('discipline')).toBe(false);
  });

  it('counts the filters that narrow the figures, not the chosen project nor the log', () => {
    expect(activeFilterCount({ logType: 'SD', projectIds: ['p1'] })).toBe(0);
    expect(activeFilterCount({ projectIds: ['p1'], logType: 'MS', from: '2026-01-01' })).toBe(1);
  });

  it('never shows the log as a removable chip', () => {
    const filters = { logType: 'MS' as const, category: ['Doors'] };
    expect(filterChips(filters, ['logType', 'category']).map((c) => c.id)).toEqual(['category']);
    expect(panelFilterCount(filters, ['logType', 'category'])).toBe(1);
  });

  it('removes the project list for a single-project request', () => {
    expect(projectFilters({ projectIds: ['p1'], logType: 'SD' })).toEqual({ logType: 'SD' });
  });
});
