import { describe, expect, it } from 'vitest';
import { kpiFilterOfRequest } from './criteria';

describe('kpiFilterOfRequest', () => {
  it('maps the dimension filters of a request and the D5 date range, never the register-only filters', () => {
    const filter = kpiFilterOfRequest({
      logType: 'MS', discipline: ['STR'], group: ['S'], category: ['1.04'], subcontractor: ['gamma'],
      location1: ['P01'], location2: ['L2'], location3: ['Z'], from: '2026-09-01', status: ['C'], q: 'slab',
    });
    expect(filter).toEqual({
      logTypes: ['MS'], disciplines: ['STR'], groups: ['S'], categories: ['1.04'], subcontractors: ['gamma'],
      location1: ['P01'], location2: ['L2'], location3: ['Z'], dateRange: { from: '2026-09-01', to: null },
    });
  });

  it('has no date range when neither end is given', () => {
    expect(kpiFilterOfRequest({ logType: 'SD' })).toEqual({ logTypes: ['SD'] });
  });
});
