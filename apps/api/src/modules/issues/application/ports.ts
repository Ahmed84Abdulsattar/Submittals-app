import type { Issue, IssueCreate, IssueListQuery, IssueUpdate } from '@innovo/contracts';
import type { IssueStatus } from '@innovo/domain';

/** The fields of a new issue; the status is decided by the use case (D57). */
export type NewIssueFields = Omit<IssueCreate, 'status'>;

/**
 * Storage of the issues (Area of Concern + Impact Log). Issues are company-wide (D46, ADR-0017 B): no call is scoped to
 * a project; a new issue has no project, an update never touches the hidden project link of an older one.
 */
export interface IssueRepository {
  /** Filtered and sorted in the database; `skip` / `take` is the page window. */
  list(
    query: IssueListQuery,
    window: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: readonly Issue[]; readonly total: number }>;
  /** Stored with `status` (always the initial status, D57). */
  create(input: NewIssueFields, status: IssueStatus, createdBy: string): Promise<Issue>;
  /**
   * Only the fields in `patch` change; null when there is no such issue. With `whileStatus` the update applies only
   * while the issue still has that status (a concurrent status change wins), else null.
   */
  update(issueId: string, patch: IssueUpdate, whileStatus?: IssueStatus): Promise<Issue | null>;
  /** The current status; null when there is no such issue. */
  statusOf(issueId: string): Promise<IssueStatus | null>;
}

/** One `audit_log` entry of an issue status change (issue.closed, issue.reopened). */
export interface IssueAuditEntry {
  readonly actorId: string;
  readonly action: 'issue.closed' | 'issue.reopened';
  readonly issueId: string;
  readonly from: IssueStatus;
  readonly to: IssueStatus;
}

export interface IssueAuditTrail {
  record(entry: IssueAuditEntry): Promise<void>;
}

/** Runs an edit with a status change and its audit entry in one transaction. */
export interface IssueUnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}

export const ISSUE_REPOSITORY = Symbol('ISSUE_REPOSITORY');
export const ISSUE_AUDIT_TRAIL = Symbol('ISSUE_AUDIT_TRAIL');
export const ISSUE_UNIT_OF_WORK = Symbol('ISSUE_UNIT_OF_WORK');
