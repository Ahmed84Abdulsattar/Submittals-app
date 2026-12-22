import { describe, expect, it } from 'vitest';
import {
  INITIAL_LESSON_STATUS,
  LessonNotYoursError,
  LessonReviewError,
  LessonReviewNoteRequiredError,
  assertLessonAction,
  canSeeLesson,
  canSeeLessonChange,
  isWaitingForReview,
  lessonActions,
  reviewLesson,
  type LessonActor,
  type LessonReviewState,
  type LessonStatus,
} from './lesson-review';

const author: LessonActor = { id: 'author', canApprove: false };
const other: LessonActor = { id: 'other', canApprove: false };
const admin: LessonActor = { id: 'admin', canApprove: true };
const lesson = (status: LessonStatus, change: LessonReviewState['change'] = null): LessonReviewState => ({
  status,
  authorId: 'author',
  change,
});
const changeBy = (proposedById: string, status: 'IN_REVIEW' | 'CHANGES_REQUESTED' = 'IN_REVIEW') => ({
  status,
  proposedById,
});

describe('lesson review: visibility (ADR-0022)', () => {
  it('starts every lesson as a draft', () => {
    expect(INITIAL_LESSON_STATUS).toBe('DRAFT');
  });

  it.each<[LessonStatus, boolean, boolean, boolean]>([
    ['DRAFT', true, false, false],
    ['IN_REVIEW', true, false, true],
    ['CHANGES_REQUESTED', true, false, true],
    ['APPROVED', true, true, true],
  ])('%s: author %s, others %s, reviewers %s', (status, byAuthor, byOther, byAdmin) => {
    expect(canSeeLesson(lesson(status), author)).toBe(byAuthor);
    expect(canSeeLesson(lesson(status), other)).toBe(byOther);
    expect(canSeeLesson(lesson(status), admin)).toBe(byAdmin);
  });

  it('shows a pending change to its proposer and reviewers only', () => {
    const s = lesson('APPROVED', changeBy('other'));
    expect(canSeeLessonChange(s, other)).toBe(true);
    expect(canSeeLessonChange(s, admin)).toBe(true);
    expect(canSeeLessonChange(s, author)).toBe(false);
    expect(canSeeLessonChange(lesson('APPROVED'), admin)).toBe(false);
  });

  it('waits for review when submitted, or when a change is submitted', () => {
    expect(isWaitingForReview(lesson('IN_REVIEW'))).toBe(true);
    expect(isWaitingForReview(lesson('APPROVED', changeBy('other')))).toBe(true);
    expect(isWaitingForReview(lesson('APPROVED', changeBy('other', 'CHANGES_REQUESTED')))).toBe(false);
    expect(isWaitingForReview(lesson('CHANGES_REQUESTED'))).toBe(false);
  });
});

describe('lesson review: actions', () => {
  it('lets the author edit and submit a draft or a returned lesson only', () => {
    for (const status of ['DRAFT', 'CHANGES_REQUESTED'] as const) {
      expect(lessonActions(lesson(status), author)).toMatchObject({ edit: true, submit: true, proposeChange: false });
      expect(() => assertLessonAction('edit', lesson(status), admin)).toThrow(LessonNotYoursError);
    }
    expect(() => assertLessonAction('edit', lesson('IN_REVIEW'), author)).toThrow(LessonReviewError);
    expect(() => assertLessonAction('submit', lesson('IN_REVIEW'), author)).toThrow(LessonReviewError);
  });

  it('locks an approved lesson: no edit, a change is proposed instead', () => {
    const approved = lesson('APPROVED');
    expect(() => assertLessonAction('edit', approved, author)).toThrow(/locked/);
    expect(lessonActions(approved, other)).toMatchObject({ edit: false, proposeChange: true, review: false });
  });

  it('keeps one pending change: its proposer may revise or withdraw it, others are refused', () => {
    const pending = lesson('APPROVED', changeBy('other'));
    expect(() => assertLessonAction('proposeChange', pending, other)).not.toThrow();
    expect(() => assertLessonAction('proposeChange', pending, author)).toThrow(LessonReviewError);
    expect(() => assertLessonAction('withdrawChange', pending, author)).toThrow(LessonNotYoursError);
    expect(() => assertLessonAction('withdrawChange', pending, admin)).not.toThrow();
    expect(() => assertLessonAction('withdrawChange', lesson('APPROVED'), admin)).toThrow(LessonReviewError);
  });

  it('lets admins delete any lesson and authors their own only while it is a draft or returned', () => {
    expect(lessonActions(lesson('APPROVED'), admin).delete).toBe(true);
    expect(lessonActions(lesson('IN_REVIEW'), admin).delete).toBe(true);
    expect(lessonActions(lesson('DRAFT'), author).delete).toBe(true);
    expect(lessonActions(lesson('CHANGES_REQUESTED'), author).delete).toBe(true);
    expect(lessonActions(lesson('IN_REVIEW'), author).delete).toBe(false);
    expect(lessonActions(lesson('APPROVED'), author).delete).toBe(false);
    expect(lessonActions(lesson('DRAFT'), other).delete).toBe(false);
  });

  it('refuses an author deleting a lesson that is in review', () => {
    expect(() => assertLessonAction('delete', lesson('IN_REVIEW'), author)).toThrow(LessonReviewError);
  });
});

describe('lesson review: decisions', () => {
  it('approves or returns a submitted lesson', () => {
    expect(reviewLesson(lesson('IN_REVIEW'), admin, 'approve')).toEqual({ target: 'lesson', status: 'APPROVED' });
    expect(reviewLesson(lesson('IN_REVIEW'), admin, 'return', 'Add the date')).toEqual({
      target: 'lesson',
      status: 'CHANGES_REQUESTED',
    });
  });

  it('applies or returns a submitted change of an approved lesson', () => {
    const pending = lesson('APPROVED', changeBy('other'));
    expect(reviewLesson(pending, admin, 'approve')).toEqual({ target: 'change', result: 'applied' });
    expect(reviewLesson(pending, admin, 'return', 'Keep the old title')).toEqual({
      target: 'change',
      result: 'CHANGES_REQUESTED',
    });
  });

  it('refuses a return without a note, a non-reviewer, and a lesson with nothing waiting', () => {
    expect(() => reviewLesson(lesson('IN_REVIEW'), admin, 'return', '  ')).toThrow(LessonReviewNoteRequiredError);
    expect(() => reviewLesson(lesson('IN_REVIEW'), author, 'approve')).toThrow(LessonNotYoursError);
    for (const status of ['DRAFT', 'CHANGES_REQUESTED', 'APPROVED'] as const)
      expect(() => reviewLesson(lesson(status), admin, 'approve')).toThrow(LessonReviewError);
  });
});
