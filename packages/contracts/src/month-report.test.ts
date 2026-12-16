import { describe, expect, it } from 'vitest';
import { MAX_REPORT_TEXT, SaveMonthReportSchema } from './month-report';

const text = { technicalIssues: 'Facade brackets late.', actionsTaken: '', impactNotes: '' };

describe('SaveMonthReportSchema', () => {
  it('takes the whole text, empty parts included, and trims it', () => {
    const parsed = SaveMonthReportSchema.parse({ text: { ...text, impactNotes: '  Two days.  ' } });
    expect(parsed.text.impactNotes).toBe('Two days.');
    expect(parsed.reason).toBeUndefined();
  });

  it('refuses a missing part, too long a text and a reason that says nothing', () => {
    expect(SaveMonthReportSchema.safeParse({ text: { technicalIssues: 'x' } }).success).toBe(false);
    expect(SaveMonthReportSchema.safeParse({ text: { ...text, actionsTaken: 'x'.repeat(MAX_REPORT_TEXT + 1) } }).success).toBe(false);
    expect(SaveMonthReportSchema.safeParse({ text, reason: 'typo' }).success).toBe(false);
  });
});
