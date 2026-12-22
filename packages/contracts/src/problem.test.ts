import { describe, expect, it } from 'vitest';
import { DOMAIN_ERROR_PROBLEM, PROBLEM_CODES, problemReason } from './problem';

describe('DOMAIN_ERROR_PROBLEM', () => {
  it('answers a month that was never closed with NOT_FOUND and a rule a request breaks with VALIDATION_FAILED', () => {
    expect(DOMAIN_ERROR_PROBLEM.MONTH_NOT_CLOSED).toBe('NOT_FOUND');
    for (const code of ['INVALID_DATE', 'CORRECTION_REASON_REQUIRED', 'RETURNED_BEFORE_SUBMITTED', 'INVALID_CORRECTION_VALUE']) {
      expect(DOMAIN_ERROR_PROBLEM[code]).toBe('VALIDATION_FAILED');
    }
  });

  it('only names problem codes the API can answer', () => {
    for (const code of Object.values(DOMAIN_ERROR_PROBLEM)) expect(PROBLEM_CODES).toContain(code);
  });
});

describe('problemReason', () => {
  const base = { type: 'about:blank', title: 'Conflict', status: 409, code: 'CONFLICT' as const };

  it('prefers the specific rule id and the detail', () => {
    const reason = problemReason({
      ...base,
      detail: 'Project i128 is archived.',
      errors: [{ path: '', message: 'archived', code: 'PROJECT_ARCHIVED' }],
    });
    expect(reason).toEqual({ code: 'PROJECT_ARCHIVED', message: 'Project i128 is archived.' });
  });

  it('falls back to the first error message, then the title, never an empty text', () => {
    expect(
      problemReason({ ...base, errors: [{ path: 'file', message: 'Row 245 repeats SD-1 Rev 1' }] }),
    ).toEqual({ code: 'CONFLICT', message: 'Row 245 repeats SD-1 Rev 1' });
    expect(problemReason({ ...base, detail: '  ' })).toEqual({
      code: 'CONFLICT',
      message: 'Conflict',
    });
  });
});
