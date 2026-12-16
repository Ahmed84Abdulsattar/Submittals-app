import { describe, expect, it } from 'vitest';
import { LESSON_STATUSES as DOMAIN_LESSON_STATUSES } from '@innovo/domain';
import { LESSON_STATUSES, LessonListQuerySchema, ReviewLessonSchema, lessonQueryFromParams } from './lesson';
import { DOMAIN_ERROR_PROBLEM } from './problem';
import { ROLE_PERMISSIONS } from './reference';

describe('lessons learned: management review (ADR-0022)', () => {
  it('lets every role but the viewer write, and only admins approve', () => {
    for (const role of ['ADMIN', 'TECHNICAL_MANAGER', 'ENGINEER'] as const)
      expect(ROLE_PERMISSIONS[role]).toContain('lessons:write');
    expect(ROLE_PERMISSIONS.VIEWER).not.toContain('lessons:write');
    expect(ROLE_PERMISSIONS.ADMIN).toContain('lessons:approve');
    for (const role of ['TECHNICAL_MANAGER', 'ENGINEER', 'VIEWER'] as const)
      expect(ROLE_PERMISSIONS[role]).not.toContain('lessons:approve');
  });

  it('uses the statuses of the shared review rules', () => {
    expect(LESSON_STATUSES).toEqual(DOMAIN_LESSON_STATUSES);
  });

  it('requires a note to return, not to approve, and always the version that was read', () => {
    const expectedUpdatedAt = '2026-12-15T08:00:00.000Z';
    expect(ReviewLessonSchema.safeParse({ decision: 'approve' }).success).toBe(false);
    expect(ReviewLessonSchema.safeParse({ decision: 'approve', expectedUpdatedAt }).success).toBe(true);
    const bare = ReviewLessonSchema.safeParse({ decision: 'return', note: '   ', expectedUpdatedAt });
    expect(bare.success).toBe(false);
    expect(bare.error?.issues[0]?.path).toEqual(['note']);
    expect(ReviewLessonSchema.safeParse({ decision: 'return', note: 'Add the date', expectedUpdatedAt }).success).toBe(true);
    expect(ReviewLessonSchema.safeParse({ decision: 'reject', expectedUpdatedAt }).success).toBe(false);
  });

  it('reads the waiting-for-review filter from the URL', () => {
    expect(lessonQueryFromParams(new URLSearchParams('review=waiting')).data).toEqual({ review: 'waiting' });
    expect(LessonListQuerySchema.safeParse({ review: 'all' }).success).toBe(false);
  });

  it('answers a refused review step as 409 and someone else lesson as 403', () => {
    expect(DOMAIN_ERROR_PROBLEM.LESSON_REVIEW_STATE).toBe('CONFLICT');
    expect(DOMAIN_ERROR_PROBLEM.LESSON_NOT_YOURS).toBe('FORBIDDEN');
  });
});
