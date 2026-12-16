import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  type Issue,
  type IssueCreate,
  type IssueListQuery,
  type IssuePage,
  type IssueUpdate,
} from '@innovo/contracts';
import {
  IssueStatusTransitionError,
  initialIssueStatus,
  issueStatusActionFor,
} from '@innovo/domain';
import { Inject, Injectable } from '@nestjs/common';
import { IssueNotFoundError, UnknownIssueProjectsError } from '../domain/errors';
import {
  ISSUE_AUDIT_TRAIL,
  ISSUE_REPOSITORY,
  ISSUE_UNIT_OF_WORK,
  type IssueAuditTrail,
  type IssueFieldsPatch,
  type IssueRepository,
  type IssueUnitOfWork,
  type StoredIssue,
} from './ports';
import { IssueSubmittals } from './issue-submittals';

/** GET /issues (issues:read): every issue of the company (D46); filter, sort and page in the database. */
@Injectable()
export class ListIssues {
  constructor(
    @Inject(ISSUE_REPOSITORY) private readonly issues: IssueRepository,
    @Inject(IssueSubmittals) private readonly submittals: IssueSubmittals,
  ) {}

  async execute(query: IssueListQuery): Promise<IssuePage> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE));
    const ids = query.submittalId === undefined ? undefined : await this.submittals.issuesOf(query.submittalId);
    const { items, total } = await this.issues.list(query, { skip: (page - 1) * pageSize, take: pageSize }, ids);
    return { items: await this.submittals.attach(items), page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }
}

/** An issue appears in the month-end report of every project it names, so a writer may only add projects they can open. */
async function assertProjects(issues: IssueRepository, named: readonly string[] | undefined, already: readonly string[]) {
  const added = [...new Set(named)].filter((id) => !already.includes(id));
  if (added.length > 0 && (await issues.countVisibleProjects(added)) < added.length) throw new UnknownIssueProjectsError();
}

/**
 * POST /issues (issues:write): managed in the app, no Excel import (Q10); stored without a project (D46). A new issue
 * is always OPEN (D57): a request for another start status is refused (422).
 */
@Injectable()
export class CreateIssue {
  constructor(
    @Inject(ISSUE_REPOSITORY) private readonly issues: IssueRepository,
    @Inject(IssueSubmittals) private readonly submittals: IssueSubmittals,
    @Inject(ISSUE_UNIT_OF_WORK) private readonly unitOfWork: IssueUnitOfWork,
  ) {}

  async execute(input: IssueCreate, userId: string): Promise<Issue> {
    const { status, submittals = [], ...fields } = input;
    const initial = initialIssueStatus(status);
    await assertProjects(this.issues, input.projectIds, []);
    const refs = await this.submittals.checked(submittals);
    const stored = await this.unitOfWork.run(async () => {
      const issue = await this.issues.create(fields, initial, userId);
      await this.submittals.save(issue.id, refs);
      return issue;
    });
    return attached(this.submittals, stored);
  }
}

/** One issue as the API answers it. */
async function attached(submittals: IssueSubmittals, stored: StoredIssue): Promise<Issue> {
  const [issue] = await submittals.attach([stored]);
  return issue ?? { ...stored, submittals: [] };
}

const AUDIT_ACTION = { close: 'issue.closed', reopen: 'issue.reopened' } as const;

/**
 * PATCH /issues/{issueId} (issues:write): only the fields sent change; `type` never does. A status change must be
 * allowed (D57: OPEN or REOPENED -> CLOSED, CLOSED -> REOPENED; else 422); the current status again is no change.
 * A real status change is audited (issue.closed / issue.reopened) in the same transaction as the edit.
 */
@Injectable()
export class UpdateIssue {
  constructor(
    @Inject(ISSUE_REPOSITORY) private readonly issues: IssueRepository,
    @Inject(ISSUE_AUDIT_TRAIL) private readonly audit: IssueAuditTrail,
    @Inject(ISSUE_UNIT_OF_WORK) private readonly unitOfWork: IssueUnitOfWork,
    @Inject(IssueSubmittals) private readonly submittals: IssueSubmittals,
  ) {}

  async execute(issueId: string, { submittals, ...patch }: IssueUpdate, actorId: string): Promise<Issue> {
    if (patch.projectIds !== undefined) await assertProjects(this.issues, patch.projectIds, await this.projectsOf(issueId));
    const refs = submittals === undefined ? null : await this.submittals.checked(submittals, issueId);
    const stored = await this.unitOfWork.run(async () => {
      const issue = await this.store(issueId, patch, actorId);
      if (refs !== null) await this.submittals.save(issueId, refs);
      return issue;
    });
    return attached(this.submittals, stored);
  }

  private async store(issueId: string, patch: IssueFieldsPatch, actorId: string): Promise<StoredIssue> {
    const { status: to, ...fields } = patch;
    if (to === undefined) return this.edit(issueId, patch);
    const from = await this.issues.statusOf(issueId);
    if (from === null) throw new IssueNotFoundError(issueId);
    const action = issueStatusActionFor(from, to);
    if (action === null) return this.edit(issueId, fields);
    const updated = await this.issues.update(issueId, patch, from);
    // Someone changed the status in between: their change stands, this one is refused.
    if (updated === null) throw new IssueStatusTransitionError(await this.issues.statusOf(issueId), to);
    await this.audit.record({ actorId, action: AUDIT_ACTION[action], issueId, from, to });
    return updated;
  }

  private async projectsOf(issueId: string): Promise<readonly string[]> {
    const projects = await this.issues.projectsOf(issueId);
    if (projects === null) throw new IssueNotFoundError(issueId);
    return projects;
  }

  private async edit(issueId: string, patch: IssueFieldsPatch): Promise<StoredIssue> {
    const updated = await this.issues.update(issueId, patch);
    if (updated === null) throw new IssueNotFoundError(issueId);
    return updated;
  }
}
