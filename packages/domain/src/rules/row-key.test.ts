import { describe, expect, it } from 'vitest';
import { row } from '../__tests__/builders';
import { assignRowKeys, rowKeyOf } from './row-key';

describe('rowKeyOf', () => {
  it('is log type + upper-case ref + rev for unified rows', () => {
    expect(rowKeyOf(row({ submittalRef: ' syn1-sd-1 ', rev: 2 }))).toBe('SD|UNIFIED|SYN1-SD-1|2');
  });

  it('adds the source file for legacy rows (ADR-0011)', () => {
    const legacy = row({ source: 'LEGACY', sourceFileId: 'f9', logType: 'MS' });
    expect(rowKeyOf(legacy)).toBe('MS|LEGACY:f9|T-0001|0');
  });

  it('adds Date Submitted and the occurrence only for duplicates', () => {
    expect(rowKeyOf(row({ dateSubmitted: '2026-09-01' }), { occurrence: 1 })).toBe(
      'SD|UNIFIED|T-0001|0|2026-09-01|1',
    );
  });
});

describe('assignRowKeys', () => {
  it('keeps short keys for singletons and disambiguates duplicates of Ref.+Rev.', () => {
    const rows = [
      row({ submittalRef: 'A', dateSubmitted: '2026-08-03' }),
      row({ submittalRef: 'B' }),
      row({ submittalRef: 'a', dateSubmitted: '2026-09-01' }),
      row({ submittalRef: 'A', dateSubmitted: '2026-09-01' }),
    ];
    expect(assignRowKeys(rows)).toEqual({
      keys: [
        'SD|UNIFIED|A|0|2026-08-03|1',
        'SD|UNIFIED|B|0',
        'SD|UNIFIED|A|0|2026-09-01|1',
        'SD|UNIFIED|A|0|2026-09-01|2',
      ],
      duplicates: [0, 2, 3],
    });
  });
});
