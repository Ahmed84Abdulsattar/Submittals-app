// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { sidewaysMoreOf } from './use-sideways-more';

const box = (scrollLeft: number, scrollWidth: number, clientWidth: number) => ({ scrollLeft, scrollWidth, clientWidth });

describe('sidewaysMoreOf', () => {
  it('says nothing is cut when the content fits', () => {
    expect(sidewaysMoreOf(box(0, 360, 360))).toBe('none');
    expect(sidewaysMoreOf(box(0, 361, 360))).toBe('none');
  });

  it('names the cut side as the area is scrolled', () => {
    expect(sidewaysMoreOf(box(0, 900, 360))).toBe('end');
    expect(sidewaysMoreOf(box(200, 900, 360))).toBe('both');
    expect(sidewaysMoreOf(box(540, 900, 360))).toBe('start');
  });
});
