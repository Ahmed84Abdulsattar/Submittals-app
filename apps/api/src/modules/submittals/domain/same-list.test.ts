import { describe, expect, it } from 'vitest';
import { sameList } from './same-list';

describe('sameList', () => {
  it('needs the same values in the same order', () => {
    expect(sameList([], [])).toBe(true);
    expect(sameList(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(sameList(['a', 'b'], ['b', 'a'])).toBe(false);
    expect(sameList(['a'], ['a', 'a'])).toBe(false);
  });
});
