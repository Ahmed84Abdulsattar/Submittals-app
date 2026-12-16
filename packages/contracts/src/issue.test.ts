import { describe, expect, it } from 'vitest';
import {
  ISSUE_STATUSES,
  ISSUE_STATUS_LABELS,
  IssueCreateSchema,
  IssueSchema,
  IssueUpdateSchema,
  issueQueryFromParams,
} from './issue';
import { DOMAIN_ERROR_PROBLEM, PROBLEM_STATUS } from './problem';

describe('issue status (D57)', () => {
  it('is a fixed list with a label each', () => {
    expect(ISSUE_STATUSES).toEqual(['OPEN', 'CLOSED', 'REOPENED']);
    expect(Object.values(ISSUE_STATUS_LABELS)).toEqual(['Open', 'Closed', 'Reopened']);
  });

  it('may be left out on create and must be a known value when sent', () => {
    expect(IssueCreateSchema.safeParse({ type: 'CONCERN', title: 'x' }).success).toBe(true);
    expect(
      IssueCreateSchema.safeParse({ type: 'CONCERN', title: 'x', status: 'CLOSED' }).success,
    ).toBe(true);
    expect(
      IssueCreateSchema.safeParse({ type: 'CONCERN', title: 'x', status: 'Open' }).success,
    ).toBe(false);
    expect(IssueUpdateSchema.safeParse({ status: 'REOPENED' }).success).toBe(true);
    expect(IssueUpdateSchema.safeParse({ status: 'In progress' }).success).toBe(false);
  });

  it('is required in a response', () => {
    const issue = { id: 'i1', type: 'IMPACT', title: 'x', buildingCodes: [], projectIds: [], submittals: [], createdAt: '2026-12-01T08:00:00.000Z' };
    const nulls = Object.fromEntries(
      [
        'category',
        'resolution',
        'actionsTaken',
        'closedAt',
        'issuedAt',
        'actionBy',
        'targetDate',
        'suggestion',
        'letterReference',
        'eiNo',
        'risk',
        'affectedActivities',
        'originator',
      ].map((key) => [key, null]),
    );
    expect(IssueSchema.safeParse({ ...issue, ...nulls }).success).toBe(false);
    expect(IssueSchema.safeParse({ ...issue, ...nulls, status: 'OPEN' }).success).toBe(true);
  });

  it('takes the submittals it affects as a Ref. in a log, at most 20, nothing of a row', () => {
    const link = { projectId: 'p1', logType: 'SD', submittalRef: ' SD-1 ' };
    const create = (submittals: object[]) => IssueCreateSchema.safeParse({ type: 'CONCERN', title: 'x', submittals });
    expect(create([link]).data?.submittals).toEqual([{ ...link, submittalRef: 'SD-1' }]);
    expect(create([{ ...link, submittalId: 's1' }]).success).toBe(false);
    expect(create(Array.from({ length: 21 }, () => link)).success).toBe(false);
  });

  it('names projects optionally and never takes the server fields from a client', () => {
    expect(IssueCreateSchema.safeParse({ type: 'CONCERN', title: 'x', projectIds: ['p1'], resolution: 'Fixed on site' }).success).toBe(true);
    expect(IssueCreateSchema.safeParse({ type: 'CONCERN', title: 'x', closedAt: '2026-12-01T08:00:00.000Z' }).success).toBe(false);
    expect(IssueUpdateSchema.safeParse({ createdAt: '2026-12-01T08:00:00.000Z' }).success).toBe(false);
    const q = issueQueryFromParams(new URLSearchParams('project=p1,p2'));
    expect(q.success && q.data.project).toEqual(['p1', 'p2']);
  });

  it('filters the list by the enum values only', () => {
    const ok = issueQueryFromParams(new URLSearchParams('status=OPEN,REOPENED'));
    expect(ok.success && ok.data.status).toEqual(['OPEN', 'REOPENED']);
    expect(issueQueryFromParams(new URLSearchParams('status=Open')).success).toBe(false);
  });

  it('answers a refused change with 422', () => {
    const code = DOMAIN_ERROR_PROBLEM['ISSUE_STATUS_TRANSITION_NOT_ALLOWED'];
    expect(code).toBe('ISSUE_STATUS_TRANSITION_NOT_ALLOWED');
    expect(code && PROBLEM_STATUS[code]).toBe(422);
  });
});
