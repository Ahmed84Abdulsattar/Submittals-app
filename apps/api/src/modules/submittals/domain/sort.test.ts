import { sortKeyOf } from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { sortKeyMemo } from './sort';

const TEXTS = ['Alpha', 'alpha', 'ÁLPHA', 'Délta', 'SD-00012', 'SD-0012', '  Beta  Co ', 'ﬁnish', '2026-12-18', '', 'Ω'];

describe('sortKeyMemo (the register index build asks for the same keys again and again)', () => {
  it('gives the key of sortKeyOf, the first time and every time after', () => {
    for (let round = 0; round < 3; round++) {
      for (const text of TEXTS) expect(sortKeyMemo(text)).toBe(sortKeyOf(text));
    }
  });

  it('gives null for null', () => {
    expect(sortKeyMemo(null)).toBeNull();
  });

  it('still gives the right keys after it has forgotten them all at its limit', () => {
    for (let i = 0; i < 50_010; i++) sortKeyMemo(`Sub ${i}`);
    for (const text of [...TEXTS, 'Sub 3', 'Sub 50009']) expect(sortKeyMemo(text)).toBe(sortKeyOf(text));
  });
});
