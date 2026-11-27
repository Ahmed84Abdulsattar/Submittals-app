import { describe, expect, it } from 'vitest';
import { ratio } from './ratio';

describe('ratio', () => {
  it('divides part by whole, unrounded', () => {
    expect(ratio(25, 40)).toBe(0.625);
  });

  it('returns null for a zero base (shown as "–")', () => {
    expect(ratio(0, 0)).toBeNull();
  });
});
