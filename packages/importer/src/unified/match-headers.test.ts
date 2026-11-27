import { describe, expect, it } from 'vitest';
import { matchHeaders, normaliseHeader } from './match-headers';
import { UNIFIED_SD_V1 } from './profiles';

describe('normaliseHeader', () => {
  it('ignores case, dots, colons, dashes, spaces around - and /, NBSP and line breaks', () => {
    expect(normaliseHeader('Submittal Ref. No.')).toBe('submittal ref no');
    expect(normaliseHeader('Location 1 – Phase / Package / Cluster')).toBe('location 1-phase/package/cluster');
    expect(normaliseHeader('Sub-contractor')).toBe(normaliseHeader('sub - contractor'));
    expect(normaliseHeader('Date Submitted\n')).toBe('date submitted');
  });
});

describe('matchHeaders', () => {
  const headers = UNIFIED_SD_V1.fields.map((f) => f.header);

  it('matches the canonical header row completely', () => {
    const match = matchHeaders(headers, UNIFIED_SD_V1);
    expect(match.ratio).toBe(1);
    expect(match.custom).toEqual([]);
    expect(match.missing).toEqual([]);
  });

  it('accepts aliases and reports them', () => {
    const row = headers.map((h) => (h === 'Date Submitted' ? 'Submitted date' : h));
    const match = matchHeaders(row, UNIFIED_SD_V1);
    expect(match.matched.find((m) => m.field === 'dateSubmitted')).toMatchObject({ viaAlias: true, header: 'Submitted date' });
  });

  it('keeps the first of two columns for a field; the second becomes a custom column', () => {
    const match = matchHeaders([...headers, 'Remarks', 'Zone Lead'], UNIFIED_SD_V1);
    expect(match.custom.map((c) => [c.header, c.duplicateOf])).toEqual([['Remarks', 'remarks'], ['Zone Lead', null]]);
  });

  it('lists the fields whose header is not in the row', () => {
    const match = matchHeaders(headers.filter((h) => h !== 'BBS'), UNIFIED_SD_V1);
    expect(match.missing.map((f) => f.field)).toEqual(['bbs']);
  });
});
