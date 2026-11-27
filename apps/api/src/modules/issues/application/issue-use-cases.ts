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
import { IssueNotFoundError } from '../domain/errors';
import {
  ISSUE_AUDIT_TRAIL,
  ISSUE_REPOSITORY,
  ISSUE_UNIT_OF_WORK,
  type IssueAuditTrail,
  type IssueRepository,
  type IssueUnitOfWork,
} from './ports';

/** GET /issues (issues:read): every issue of the company (D46); filter, sort and page in the database. */
@Injectable()
export class ListIssues {
  constructor(@Inject(ISSUE_REPOSITORY) private readonly issues: IssueRepository) {}

  async execute(query: IssueListQuery): Promise<IssuePage> {
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.pageSize ?? DEFAULT_PAGE_SIZE));
    const { items, total } = await this.issues.list(query, {
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return { items: [...items], page, pageSize, total, totalPages: Math.ceil(total / pageSize) };
  }
}

/**
 * POST /issues (issues:write): managed in the app, no Excel import (Q10); stored without a project (D46). A new issue
 * is always OPEN (D57): a request for another start status is refused (422).
 */
@Injectable()
export class CreateIssue {
  constructor(@Inject(ISSUE_REPOSITORY) private readonly issues: IssueRepository) {}

  async execute(input: IssueCreate, userId: string): Promise<Issue> {
    const { status, ...fields } = input;
    return this.issues.create(fields, initialIssueStatus(status), userId);
  }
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
  ) {}

  async execute(issueId: string, patch: IssueUpdate, actorId: string): Promise<Issue> {
    const { status: to, ...fields } = patch;
    if (to === undefined) return this.edit(issueId, patch);
    return this.unitOfWork.run(async () => {
      const from = await this.issues.statusOf(issueId);
      if (from === null) throw new IssueNotFoundError(issueId);
      const action = issueStatusActionFor(from, to);
      if (action === null) return this.edit(issueId, fields);
      const updated = await this.issues.update(issueId, patch, from);
      // Someone changed the status in between: their change stands, this one is refused.
      if (updated === null) throw new IssueStatusTransitionError(await this.issues.statusOf(issueId), to);
      await this.audit.record({ actorId, action: AUDIT_ACTION[action], issueId, from, to });
      return updated;
    });
  }

  private async edit(issueId: string, patch: IssueUpdate): Promise<Issue> {
    const updated = await this.issues.update(issueId, patch);
    if (updated === null) throw new IssueNotFoundError(issueId);
    return updated;
  }
}
