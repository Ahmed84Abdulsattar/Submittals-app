import {
  LESSON_CHANGE_STATUSES,
  LESSON_STATUSES,
  canSeeLesson,
  isWaitingForReview,
  type LessonActor,
  type LessonReviewState,
} from '@innovo/domain';
import { describe, expect, it } from 'vitest';
import { toStoredLesson, unchangedSince, filterOf, visibleTo, writeData, type LessonRecord } from './lesson-record';

const at = new Date('2026-12-01T08:00:00.000Z');
const record: LessonRecord = {
  id: 'l1', projectId: null, title: 'T', date: new Date('2026-10-01T00:00:00Z'), description: 'D', recommendation: 'R',
  authorId: 'u1', searchText: 'T D R', createdAt: at, updatedAt: at, createdBy: 'u1', status: 'APPROVED', reviewNote: null,
  submittedAt: at, reviewedById: 'u2', reviewedAt: at, changeTitle: 'T2', changeDate: new Date('2026-10-02T00:00:00Z'),
  changeDescription: 'D2', changeRecommendation: 'R2', changeStatus: 'CHANGES_REQUESTED', changeById: 'u3', changeAt: at,
  changeNote: 'Say more', author: { id: 'u1', name: 'One' }, reviewer: { id: 'u2', name: 'Two' },
  changeProposer: { id: 'u3', name: 'Three' },
};
const NO_CHANGE = {
  changeTitle: null, changeDate: null, changeDescription: null, changeRecommendation: null, changeStatus: null,
  changeById: null, changeAt: null, changeNote: null,
};

describe('lesson record mapping', () => {
  it('reads the review fields and the proposed change', () => {
    expect(toStoredLesson(record)).toMatchObject({
      date: '2026-10-01',
      status: 'APPROVED',
      reviewedBy: { id: 'u2', name: 'Two' },
      reviewedAt: at.toISOString(),
      change: {
        title: 'T2', date: '2026-10-02', description: 'D2', recommendation: 'R2', status: 'CHANGES_REQUESTED',
        proposedBy: { id: 'u3', name: 'Three' }, proposedAt: at.toISOString(), reviewNote: 'Say more',
      },
    });
    expect(toStoredLesson({ ...record, ...NO_CHANGE, reviewer: null, submittedAt: null })).toMatchObject({
      change: null, reviewedBy: null, submittedAt: null,
    });
  });

  it('writes only the fields named; a removed change clears every change column', () => {
    expect(writeData({ title: 'New' })).toEqual({ title: 'New' });
    expect(writeData({ date: '2026-10-03', change: null })).toEqual({ date: new Date('2026-10-03T00:00:00Z'), ...NO_CHANGE });
    const text = { title: 'a', date: '2026-10-02', description: 'b', recommendation: 'c' };
    const change = { ...text, status: 'IN_REVIEW', proposedById: 'u3', proposedAt: at.toISOString(), reviewNote: null } as const;
    expect(writeData({ change })).toEqual({
      changeTitle: 'a', changeDate: new Date('2026-10-02T00:00:00Z'), changeDescription: 'b', changeRecommendation: 'c',
      changeStatus: 'IN_REVIEW', changeById: 'u3', changeAt: at, changeNote: null,
    });
  });

  it('makes a write conditional on the states and the version read', () => {
    expect(unchangedSince(toStoredLesson(record))).toEqual({
      id: 'l1', status: 'APPROVED', changeStatus: 'CHANGES_REQUESTED', updatedAt: at,
    });
    expect(unchangedSince(toStoredLesson({ ...record, ...NO_CHANGE }))).toMatchObject({ changeStatus: null });
  });
});

/** Evaluates the few operators the lesson filters use (AND, OR, not, equality) on a flat row. */
type Row = Readonly<Record<string, unknown>>;
function holds(where: unknown, row: Row): boolean {
  return Object.entries(where as Row).every(([key, rule]) => {
    if (key === 'OR') return (rule as unknown[]).some((w) => holds(w, row));
    if (key === 'AND') return (rule as unknown[]).every((w) => holds(w, row));
    if (typeof rule === 'object' && rule !== null && 'not' in rule) return row[key] !== rule.not;
    return row[key] === rule;
  });
}

describe('lesson visibility in the query is the domain rule', () => {
  const viewers: LessonActor[] = ['author', 'proposer', 'other'].flatMap((id) => [
    { id, canApprove: false },
    { id, canApprove: true },
  ]);
  const changes: LessonReviewState['change'][] = [
    null,
    ...LESSON_CHANGE_STATUSES.map((status) => ({ status, proposedById: 'proposer' })),
  ];
  const states: LessonReviewState[] = LESSON_STATUSES.flatMap((status) =>
    (status === 'APPROVED' ? changes : [null]).map((change) => ({ status, authorId: 'author', change })),
  );
  const rowOf = (s: LessonReviewState): Row => ({
    status: s.status,
    authorId: s.authorId,
    changeStatus: s.change?.status ?? null,
    changeById: s.change?.proposedById ?? null,
  });

  it('lists and finds exactly the lessons canSeeLesson allows', () => {
    for (const viewer of viewers)
      for (const state of states)
        expect(holds(visibleTo(viewer), rowOf(state)), JSON.stringify({ viewer, state })).toBe(canSeeLesson(state, viewer));
  });

  it('review=waiting: for reviewers every waiting lesson or change; for others only their own', () => {
    for (const viewer of viewers)
      for (const state of states) {
        const own = viewer.canApprove || state.change === null || state.change.proposedById === viewer.id;
        const expected = canSeeLesson(state, viewer) && isWaitingForReview(state) && own;
        expect(holds(filterOf({ review: 'waiting' }, viewer), rowOf(state)), JSON.stringify({ viewer, state })).toBe(expected);
      }
  });

  it('adds the search and the date range to the visibility', () => {
    expect(filterOf({ q: ' crane ', dateFrom: '2026-10-01' }, { id: 'u', canApprove: false })).toMatchObject({
      date: { gte: new Date('2026-10-01T00:00:00Z') },
      searchText: { contains: 'crane', mode: 'insensitive' },
    });
  });
});
