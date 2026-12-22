import {
  IssueCreateSchema,
  IssueUpdateSchema,
  issueCategoryQueryFromParams,
  issueQueryFromParams,
  type Issue,
  type IssueCategoryList,
  type IssueCategoryQuery,
  type IssueCreate,
  type IssueListQuery,
  type IssuePage,
  type IssueUpdate,
} from '@innovo/contracts';
import { Body, Controller, Get, Inject, Param, Patch, Post, Query } from '@nestjs/common';
import { Auth, RequirePermission, ZodBody, ZodQuery, type RequestAuth } from '../../../common';
import { ListIssueCategories } from '../application/issue-categories';
import { CreateIssue, ListIssues, UpdateIssue } from '../application/issue-use-cases';

/**
 * Area of Concern and Impact Log, company-wide (D46, ADR-0017 B): no `:projectId`, so the guard applies no project
 * scope and everyone with `issues:read` sees every issue. Validation with the contract schemas, one use case per route.
 */
@Controller('issues')
export class IssuesController {
  constructor(
    @Inject(ListIssues) private readonly list: ListIssues,
    @Inject(ListIssueCategories) private readonly categories: ListIssueCategories,
    @Inject(CreateIssue) private readonly create: CreateIssue,
    @Inject(UpdateIssue) private readonly update: UpdateIssue,
  ) {}

  @Get()
  @RequirePermission('issues:read')
  get(@Query(new ZodQuery<IssueListQuery>(issueQueryFromParams)) query: IssueListQuery): Promise<IssuePage> {
    return this.list.execute(query);
  }

  @Get('by-category')
  @RequirePermission('issues:read')
  byCategory(
    @Query(new ZodQuery<IssueCategoryQuery>(issueCategoryQueryFromParams)) query: IssueCategoryQuery,
  ): Promise<IssueCategoryList> {
    return this.categories.execute(query.type);
  }

  @Post()
  @RequirePermission('issues:write')
  post(@Auth() auth: RequestAuth, @Body(new ZodBody(IssueCreateSchema)) body: IssueCreate): Promise<Issue> {
    return this.create.execute(body, auth.user.id);
  }

  @Patch(':issueId')
  // Owner rule 21 Dec 2026: anyone with issues:write creates an issue; only an admin edits, closes or reopens one.
  @RequirePermission('issues:manage')
  patch(
    @Auth() auth: RequestAuth,
    @Param('issueId') issueId: string,
    @Body(new ZodBody(IssueUpdateSchema)) body: IssueUpdate,
  ): Promise<Issue> {
    return this.update.execute(issueId, body, auth.user.id);
  }
}
