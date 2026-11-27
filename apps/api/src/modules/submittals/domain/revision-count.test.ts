import { describe, expect, it } from 'vitest';
import { revisionCounter } from './revision-count';

describe('revisionCounter (D39)', () => {
  const counter = revisionCounter([
    { logType: 'SD', submittalRef: 'SD-001', removed: false },
    { logType: 'SD', submittalRef: ' sd-001 ', removed: false },
    { logType: 'SD', submittalRef: 'SD-001', removed: true },
    { logType: 'MS', submittalRef: 'SD-001', removed: false },
    { logType: 'SD', submittalRef: 'SD-002', removed: true },
  ]);

  it('counts every revision of the Ref. in its log type, Ref. compared as the domain does', () => {
    expect(counter({ logType: 'SD', submittalRef: 'SD-001' })).toBe(2);
    expect(counter({ logType: 'MS', submittalRef: 'sd-001' })).toBe(1);
  });

  it('leaves soft-removed rows out but never answers less than 1', () => {
    expect(counter({ logType: 'SD', submittalRef: 'SD-002' })).toBe(1);
    expect(counter({ logType: 'SD', submittalRef: 'UNKNOWN' })).toBe(1);
  });
});
