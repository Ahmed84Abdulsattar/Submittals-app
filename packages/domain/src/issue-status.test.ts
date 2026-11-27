import { describe, expect, it } from 'vitest';
import {
  INITIAL_ISSUE_STATUS,
  ISSUE_STATUSES,
  ISSUE_STATUS_TRANSITION_MESSAGE,
  IssueStatusTransitionError,
  canChangeIssueStatus,
  initialIssueStatus,
  issueStatusActionFor,
  nextIssueStatus,
  type IssueStatus,
  type IssueStatusAction,
} from './issue-status';

describe('issue status (D57)', () => {
  it('starts every new issue OPEN', () => {
    expect(INITIAL_ISSUE_STATUS).toBe('OPEN');
    expect(ISSUE_STATUSES).toEqual(['OPEN', 'CLOSED', 'REOPENED']);
  });

  it.each<[IssueStatus, IssueStatusAction, IssueStatus]>([
    ['OPEN', 'close', 'CLOSED'],
    ['REOPENED', 'close', 'CLOSED'],
    ['CLOSED', 'reopen', 'REOPENED'],
  ])('%s + %s -> %s', (from, action, to) => {
    expect(canChangeIssueStatus(from, action)).toBe(true);
    expect(nextIssueStatus(from, action)).toBe(to);
  });

  it.each<[IssueStatus, IssueStatusAction, IssueStatus]>([
    ['CLOSED', 'close', 'CLOSED'],
    ['OPEN', 'reopen', 'REOPENED'],
    ['REOPENED', 'reopen', 'REOPENED'],
  ])('refuses %s + %s with a typed error', (from, action, to) => {
    expect(canChangeIssueStatus(from, action)).toBe(false);
    let caught: unknown;
    try {
      nextIssueStatus(from, action);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(IssueStatusTransitionError);
    expect(caught).toMatchObject({
      code: 'ISSUE_STATUS_TRANSITION_NOT_ALLOWED',
      message: ISSUE_STATUS_TRANSITION_MESSAGE,
      from,
      to,
    });
  });

  it('a closed issue can be reopened and closed again', () => {
    const reopened = nextIssueStatus(nextIssueStatus(INITIAL_ISSUE_STATUS, 'close'), 'reopen');
    expect(reopened).toBe('REOPENED');
    expect(nextIssueStatus(reopened, 'close')).toBe('CLOSED');
  });

  it.each<[IssueStatus, IssueStatus, IssueStatusAction | null]>([
    ['OPEN', 'CLOSED', 'close'],
    ['REOPENED', 'CLOSED', 'close'],
    ['CLOSED', 'REOPENED', 'reopen'],
    ['OPEN', 'OPEN', null],
    ['CLOSED', 'CLOSED', null],
    ['REOPENED', 'REOPENED', null],
  ])('setting %s to %s is %s', (from, to, action) => {
    expect(issueStatusActionFor(from, to)).toBe(action);
  });

  it.each<[IssueStatus, IssueStatus]>([
    ['OPEN', 'REOPENED'],
    ['CLOSED', 'OPEN'],
    ['REOPENED', 'OPEN'],
  ])('refuses setting %s to %s', (from, to) => {
    expect(() => issueStatusActionFor(from, to)).toThrow(IssueStatusTransitionError);
  });

  it('stores a new issue OPEN and refuses any other start status', () => {
    expect(initialIssueStatus()).toBe('OPEN');
    expect(initialIssueStatus('OPEN')).toBe('OPEN');
    expect(() => initialIssueStatus('CLOSED')).toThrow(IssueStatusTransitionError);
    expect(() => initialIssueStatus('REOPENED')).toThrow(IssueStatusTransitionError);
  });
});
