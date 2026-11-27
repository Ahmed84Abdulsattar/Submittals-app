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
    const issue = { id: 'i1', type: 'IMPACT', title: 'x', buildingCodes: [] };
    const nulls = Object.fromEntries(
      [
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
