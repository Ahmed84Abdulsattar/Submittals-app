import { describe, expect, it } from 'vitest';
import { dataChecksQueryFromParams, dataChecksQueryToParams, updatesQueryFromParams, updatesQueryToParams } from './updates';

describe('the query of the Updates page', () => {
  it('asks for one page of one group and reads it back', () => {
    const query = { logType: 'MS', period: 'WEEK', group: 'NEW', q: 'B2/DRG', page: 3, pageSize: 25 } as const;
    expect(updatesQueryFromParams(updatesQueryToParams(query)).data).toEqual(query);
    const checks = { logType: 'SD', group: 'FUTURE_DATE', page: 2 } as const;
    expect(dataChecksQueryFromParams(dataChecksQueryToParams(checks)).data).toEqual(checks);
  });

  it('needs neither a group nor a page, as before', () => {
    expect(updatesQueryFromParams(new URLSearchParams()).data).toEqual({ logType: 'SD', period: 'LATEST' });
    expect(dataChecksQueryFromParams(new URLSearchParams()).data).toEqual({ logType: 'SD' });
  });

  it.each(['page=0', 'page=1.5', 'pageSize=201', 'group=COPY', `q=${'x'.repeat(201)}`])('refuses %s', (params) => {
    expect(updatesQueryFromParams(new URLSearchParams(params)).success).toBe(false);
    expect(dataChecksQueryFromParams(new URLSearchParams(params)).success).toBe(false);
  });
});
