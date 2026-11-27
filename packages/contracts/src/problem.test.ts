import { describe, expect, it } from 'vitest';
import { DOMAIN_ERROR_PROBLEM, PROBLEM_CODES, problemReason } from './problem';

describe('DOMAIN_ERROR_PROBLEM', () => {
  it('maps every missing-record domain error to NOT_FOUND', () => {
    for (const code of ['ISSUE_NOT_FOUND', 'LESSON_NOT_FOUND', 'PROJECT_NOT_FOUND']) {
      expect(DOMAIN_ERROR_PROBLEM[code]).toBe('NOT_FOUND');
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
