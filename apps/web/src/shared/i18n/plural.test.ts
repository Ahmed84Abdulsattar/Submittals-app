import { describe, expect, it } from 'vitest';
import { plural } from './plural';

describe('plural', () => {
  it('uses the singular for exactly one', () => {
    expect(plural(1, 'row')).toBe('1 row');
  });

  it('adds an s for zero and for many', () => {
    expect(plural(0, 'row')).toBe('0 rows');
    expect(plural(2, 'file')).toBe('2 files');
  });

  it('takes an irregular plural', () => {
    expect(plural(3, 'row waits', 'rows wait')).toBe('3 rows wait');
    expect(plural(1, 'row waits', 'rows wait')).toBe('1 row waits');
  });

  it('prints thousands separators', () => {
    expect(plural(1240, 'submittal')).toBe('1,240 submittals');
  });
});
