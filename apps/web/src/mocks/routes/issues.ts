import {
  ISSUE_STATUSES,
  IssueCreateSchema,
  IssueUpdateSchema,
  issueCategoryQueryFromParams,
  issueQueryFromParams,
  type Issue,
  type IssueListQuery,
  type SortDirection,
} from '@innovo/contracts';
import { groupIssuesByCategory, initialIssueStatus, issueStatusActionFor } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { paginate } from '../model/filters';
import { checkedSubmittals, issuesOfSubmittal, withSubmittals } from '../model/issue-submittals';
import { MockProblem, fieldProblems, notFound } from '../problem';
import type { StoredUser } from '../stored';

const includesAny = (wanted: readonly string[] | undefined, actual: readonly string[]) =>
  wanted === undefined || wanted.length === 0 || actual.some((value) => wanted.includes(value));

function filterIssues(rows: readonly Issue[], filters: IssueListQuery): Issue[] {
  const needle = filters.q?.trim().toLowerCase();
  return rows.filter(
    (row) =>
      includesAny(filters.type, [row.type]) &&
      includesAny(filters.status, [row.status]) &&
      includesAny(filters.building, row.buildingCodes) &&
      includesAny(filters.project, row.projectIds) &&
      (!needle || row.title.toLowerCase().includes(needle)),
  );
}

function compare(a: string | null, b: string | null, direction: SortDirection): number {
  // Empty values always go last, whichever direction.
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return direction === 'desc' ? b.localeCompare(a) : a.localeCompare(b);
}

/** Sort key of a field: status sorts in list order (OPEN, CLOSED, REOPENED), like the database enum. */
function sortKey(issue: Issue, field: NonNullable<IssueListQuery['sort']>['field']): string | null {
  return field === 'status' ? String(ISSUE_STATUSES.indexOf(issue.status)) : issue[field];
}

function sortIssues(rows: readonly Issue[], sort: IssueListQuery['sort']): Issue[] {
  const field = sort?.field ?? 'title';
  const direction = sort?.direction ?? 'asc';
  return [...rows].sort(
    (a, b) => compare(sortKey(a, field), sortKey(b, field), direction) || a.id.localeCompare(b.id),
  );
}

const NULL_FIELDS = {
  issuedAt: null,
  actionBy: null,
  targetDate: null,
  suggestion: null,
  letterReference: null,
  eiNo: null,
  risk: null,
  affectedActivities: null,
  originator: null,
  category: null,
  resolution: null,
  actionsTaken: null,
} as const;

/** Company-wide (D46): no project in the path, no project scoping; `issues:read` / `issues:write` only. */
const base = '*/api/issues';

const getIssues = (ctx: HandlerContext) =>
  http.get(base, ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'issues:read');
      const query = issueQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const { submittalId, sort, page, pageSize } = query.data;
      const all = await ctx.db.issues();
      const scoped = submittalId === undefined ? all : await issuesOfSubmittal(ctx, user, all, submittalId);
      const found = paginate(sortIssues(filterIssues(scoped, query.data), sort), page, pageSize);
      return HttpResponse.json({ ...found, items: await withSubmittals(ctx, user, found.items) });
    }),
  );

const getIssuesByCategory = (ctx: HandlerContext) =>
  http.get(`${base}/by-category`, ({ request }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'issues:read');
      const query = issueCategoryQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const { type } = query.data;
      const ofType = (await ctx.db.issues()).filter((i) => i.type === type);
      const items = groupIssuesByCategory(ofType.map(({ category, status }) => ({ category, status, count: 1 })));
      return HttpResponse.json({ type, items });
    }),
  );

/** As the API: a writer may only add projects they can open. */
async function assertProjects(ctx: HandlerContext, user: StoredUser, named: readonly string[] = [], already: readonly string[] = []) {
  const open = (await ctx.db.projects()).filter((p) => canSee(user, p)).map((p) => p.id);
  if (named.some((id) => !already.includes(id) && !open.includes(id)))
    throw new MockProblem('VALIDATION_FAILED', 'Choose only projects that you can open.');
}

const postIssues = (ctx: HandlerContext) =>
  http.post(base, ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'issues:write');
      const input = await readBody(request, IssueCreateSchema);
      await assertProjects(ctx, user, input.projectIds);
      const submittals = await checkedSubmittals(ctx, user, input.submittals ?? []);
      const status = initialIssueStatus(input.status);
      const now = new Date().toISOString();
      const issue: Issue = { ...NULL_FIELDS, buildingCodes: [], projectIds: [], ...input, submittals, status, id: ctx.newId(), createdAt: now, closedAt: status === 'CLOSED' ? now : null };
      await ctx.db.saveIssues([...(await ctx.db.issues()), issue]);
      return created((await withSubmittals(ctx, user, [issue]))[0] ?? issue);
    }),
  );

const patchIssuesByIssueId = (ctx: HandlerContext) =>
  http.patch(`${base}/:issueId`, ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'issues:write');
      const update = await readBody(request, IssueUpdateSchema);
      const all = await ctx.db.issues();
      const current = all.find((i) => i.id === param(params, 'issueId'));
      if (current === undefined) throw notFound(`Issue "${param(params, 'issueId')}"`);
      await assertProjects(ctx, user, update.projectIds, current.projectIds);
      const submittals = update.submittals === undefined ? current.submittals : await checkedSubmittals(ctx, user, update.submittals, current.submittals);
      if (update.status !== undefined) issueStatusActionFor(current.status, update.status);
      const moved = update.status !== undefined && update.status !== current.status;
      const closedAt = moved ? (update.status === 'CLOSED' ? new Date().toISOString() : null) : current.closedAt;
      const next: Issue = { ...current, ...update, submittals, closedAt };
      await ctx.db.saveIssues(all.map((i) => (i.id === next.id ? next : i)));
      return HttpResponse.json((await withSubmittals(ctx, user, [next]))[0] ?? next);
    }),
  );

export function issueHandlers(ctx: HandlerContext) {
  return [getIssues(ctx), getIssuesByCategory(ctx), postIssues(ctx), patchIssuesByIssueId(ctx)];
}
