import { describe, expect, it } from 'vitest';
import { issueQueryFromParams, issueQueryToParams } from './issue';
import {
  portfolioFiltersFromParams,
  subcontractorQueryFromParams,
  submittalQueryFromParams,
  submittalQueryToParams,
} from './submittal-query';

describe('submittal list query wire format', () => {
  it('round-trips filters, search, sort and paging', () => {
    const query = {
      logType: 'AB' as const,
      status: ['B', 'UR'],
      revisionState: ['L' as const, 'S' as const],
      location2: ['Block A'],
      from: '2026-01-01',
      to: '2026-09-30',
      overdue: true,
      q: 'roof',
      sort: { field: 'dateSubmitted' as const, direction: 'desc' as const },
      page: 2,
      pageSize: 25,
    };
    const params = submittalQueryToParams(query);
    expect(params.toString()).toContain('status=B%2CUR');
    expect(params.get('logType')).toBe('AB');
    expect(params.get('sort')).toBe('-dateSubmitted');
    expect(params.get('overdue')).toBe('true');
    const parsed = submittalQueryFromParams(params);
    expect(parsed.success).toBe(true);
    expect(parsed.data).toEqual(query);
  });

  it('rejects unknown params, bad sort fields, bad dates and oversized pages', () => {
    expect(submittalQueryFromParams(new URLSearchParams('colour=red')).success).toBe(false);
    expect(submittalQueryFromParams(new URLSearchParams('sort=-nope')).success).toBe(false);
    expect(submittalQueryFromParams(new URLSearchParams('pageSize=5000')).success).toBe(false);
    expect(submittalQueryFromParams(new URLSearchParams('page=abc')).success).toBe(false);
    expect(submittalQueryFromParams(new URLSearchParams('from=2026-13-40')).success).toBe(false);
    expect(submittalQueryFromParams(new URLSearchParams('logType=MEP')).success).toBe(false);
  });

  it('rejects a date range that ends before it starts', () => {
    const result = submittalQueryFromParams(new URLSearchParams('from=2026-09-01&to=2026-01-01'));
    expect(result.success).toBe(false);
  });

  it('takes exactly one log type, SD when absent (D40)', () => {
    expect(submittalQueryFromParams(new URLSearchParams()).data?.logType).toBe('SD');
    expect(submittalQueryFromParams(new URLSearchParams('logType=AB')).data?.logType).toBe('AB');
    expect(submittalQueryFromParams(new URLSearchParams('logType=SD,MS')).success).toBe(false);
    expect(submittalQueryFromParams(new URLSearchParams('logType=SD&logType=MS')).success).toBe(
      false,
    );
    expect(portfolioFiltersFromParams(new URLSearchParams('logType=SD,AB')).success).toBe(false);
  });

  it('rejects location filters for Material, accepts them for Shop Drawings and As Built', () => {
    expect(submittalQueryFromParams(new URLSearchParams('logType=MS&location1=P1')).success).toBe(
      false,
    );
    expect(submittalQueryFromParams(new URLSearchParams('logType=SD&location1=P1')).success).toBe(
      true,
    );
    expect(submittalQueryFromParams(new URLSearchParams('logType=AB&location2=B1')).success).toBe(
      true,
    );
    expect(submittalQueryFromParams(new URLSearchParams('location3=L2')).success).toBe(true);
  });

  it('subcontractor pages take the KPI filters without a subcontractor', () => {
    const ok = subcontractorQueryFromParams(new URLSearchParams('logType=MS&projectIds=a,b'));
    expect(ok.data).toEqual({ logType: 'MS', projectIds: ['a', 'b'] });
    expect(subcontractorQueryFromParams(new URLSearchParams('subcontractor=x')).success).toBe(
      false,
    );
    expect(subcontractorQueryFromParams(new URLSearchParams('sort=rev')).success).toBe(false);
  });

  it('accepts an empty query and the old dateField parameter is gone', () => {
    expect(submittalQueryFromParams(new URLSearchParams()).success).toBe(true);
    expect(submittalQueryFromParams(new URLSearchParams('dateField=dateSubmitted')).success).toBe(
      false,
    );
  });

  it('knows projectIds only on the portfolio queries', () => {
    expect(portfolioFiltersFromParams(new URLSearchParams('projectIds=a,b')).success).toBe(true);
    expect(submittalQueryFromParams(new URLSearchParams('projectIds=a')).success).toBe(false);
  });
});

describe('issue list query wire format', () => {
  it('round-trips', () => {
    const query = { type: ['IMPACT' as const], page: 1 };
    expect(issueQueryFromParams(issueQueryToParams(query)).data).toEqual(query);
  });
});
