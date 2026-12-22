import { describe, expect, it } from 'vitest';
import { dashboardMessages as text } from './messages';

describe('dashboard wording', () => {
  it('writes every count in one format, thousands separated, with the right noun', () => {
    expect(text.recent.line('3 approved', 1)).toBe('Last 7 days: 3 approved, in 1 project.');
    expect(text.recent.line('3 approved', 1240)).toBe('Last 7 days: 3 approved, in 1,240 projects.');
    expect(text.recent.APPROVED(1695)).toBe('1,695 approved');
    expect(text.recent.other(1)).toBe('1 change');
    expect(text.recent.other(2500)).toBe('2,500 changes');
    expect(text.review.undated(1200)).toBe('1,200 answered without usable dates are left out.');
    expect(text.projects.noRows(1)).toBe('1 project has no rows in this log');
    expect(text.projects.noRows(1100)).toBe('1,100 projects have no rows in this log');
    expect(text.projects.found(1)).toBe('1 project found');
    expect(text.projects.found(1100)).toBe('1,100 projects found');
  });
});
