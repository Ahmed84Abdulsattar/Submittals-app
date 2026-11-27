import {
  IssueCreateSchema,
  IssueUpdateSchema,
  issueQueryFromParams,
  type Issue,
  type IssueCreate,
  type IssueListQuery,
  type IssuePage,
  type IssueUpdate,
} from '@innovo/contracts';
import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { CreateIssue, ListIssues, UpdateIssue } from '../application/issue-use-cases';

/**
 * Area of Concern and Impact Log, company-wide (D46, ADR-0017 B): no `:projectId`, so the guard applies no project
 * scope and everyone with `issues:read` sees every issue. Validation with the contract schemas, one use case per route.
 */
@Controller('issues')
export class IssuesController {
  constructor(
    @Inject(ListIssues) private readonly list: ListIssues,
    @Inject(CreateIssue) private readonly create: CreateIssue,
    @Inject(UpdateIssue) private readonly update: UpdateIssue,
  ) {}

  @Get()
  @RequirePermission('issues:read')
  get(@Query(new ZodQuery<IssueListQuery>(issueQueryFromParams)) query: IssueListQuery): Promise<IssuePage> {
    return this.list.execute(query);
  }

  @Post()
  @RequirePermission('issues:write')
  post(@Auth() auth: RequestAuth, @Body(new ZodBody(IssueCreateSchema)) body: IssueCreate): Promise<Issue> {
    return this.create.execute(body, auth.user.id);
  }

  @Patch(':issueId')
  @RequirePermission('issues:write')
  patch(
    @Auth() auth: RequestAuth,
    @Param('issueId') issueId: string,
    @Body(new ZodBody(IssueUpdateSchema)) body: IssueUpdate,
  ): Promise<Issue> {
    return this.update.execute(issueId, body, auth.user.id);
  }
}
