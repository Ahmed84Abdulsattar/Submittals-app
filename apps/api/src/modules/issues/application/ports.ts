import type { Issue, IssueCreate, IssueListQuery, IssueType, IssueUpdate } from '@innovo/contracts';
import type { IssueCategoryCount, IssueStatus, SubmittalRefOf } from '@innovo/domain';

/** The fields of a new issue; the status is decided by the use case (D57). */
export type NewIssueFields = Omit<IssueCreate, 'status' | 'submittals'>;
export type IssueFieldsPatch = Omit<IssueUpdate, 'submittals'>;

/** An issue as stored in its own table; the submittals it affects are kept apart (`IssueLinkStore`). */
export type StoredIssue = Omit<Issue, 'submittals'>;

/**
 * Storage of the issues (Area of Concern + Impact Log). Issues are company-wide (D46, ADR-0017 B): no call is scoped to
 * a project; a new issue has no project, an update never touches the hidden project link of an older one.
 */
export interface IssueRepository {
  /** Filtered and sorted in the database; `skip` / `take` is the page window. */
  list(
    query: IssueListQuery,
    window: { readonly skip: number; readonly take: number },
    /** Only these issues (those of one submittal). */
    ids?: readonly string[],
  ): Promise<{ readonly items: readonly StoredIssue[]; readonly total: number }>;
  /** Every issue of one sheet, counted per category text (as typed) and status. */
  countByCategory(type: IssueType): Promise<readonly IssueCategoryCount[]>;
  /** Stored with `status` (always the initial status, D57). */
  create(input: NewIssueFields, status: IssueStatus, createdBy: string): Promise<StoredIssue>;
  /**
   * Only the fields in `patch` change; null when there is no such issue. With `whileStatus` the update applies only
   * while the issue still has that status (a concurrent status change wins), else null.
   */
  update(issueId: string, patch: IssueFieldsPatch, whileStatus?: IssueStatus): Promise<StoredIssue | null>;
  /** The projects the issue names; null when there is no such issue. */
  projectsOf(issueId: string): Promise<readonly string[] | null>;
  /** How many of `projectIds` exist and are open to the signed-in user. */
  countVisibleProjects(projectIds: readonly string[]): Promise<number>;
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

/** The submittals issues affect (ADR-0017 A2). Row-level security: only links to projects the user can open are seen or written. */
export interface IssueLinkStore {
  of(issueIds: readonly string[]): Promise<ReadonlyMap<string, readonly SubmittalRefOf[]>>;
  /** Makes the links the user sees equal to `refs`. */
  replace(issueId: string, refs: readonly SubmittalRefOf[]): Promise<void>;
  /** The issues that affect a submittal. */
  issuesOf(ref: SubmittalRefOf): Promise<readonly string[]>;
}
export const ISSUE_LINK_STORE = Symbol('ISSUE_LINK_STORE');
