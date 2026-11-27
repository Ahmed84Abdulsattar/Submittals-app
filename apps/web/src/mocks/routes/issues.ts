import {
  ISSUE_STATUSES,
  IssueCreateSchema,
  IssueUpdateSchema,
  issueQueryFromParams,
  type Issue,
  type IssueListQuery,
  type SortDirection,
} from '@innovo/contracts';
import { initialIssueStatus, issueStatusActionFor } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { requirePermission } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { paginate } from '../model/filters';
import { MockProblem, fieldProblems, notFound } from '../problem';

const includesAny = (wanted: readonly string[] | undefined, actual: readonly string[]) =>
  wanted === undefined || wanted.length === 0 || actual.some((value) => wanted.includes(value));

function filterIssues(rows: readonly Issue[], filters: IssueListQuery): Issue[] {
  const needle = filters.q?.trim().toLowerCase();
  return rows.filter(
    (row) =>
      includesAny(filters.type, [row.type]) &&
      includesAny(filters.status, [row.status]) &&
      includesAny(filters.building, row.buildingCodes) &&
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
} as const;

/** Company-wide (D46): no project in the path, no project scoping; `issues:read` / `issues:write` only. */
const base = '*/api/issues';

const getIssues = (ctx: HandlerContext) =>
  http.get(base, ({ request }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'issues:read');
      const query = issueQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const rows = sortIssues(filterIssues(await ctx.db.issues(), query.data), query.data.sort);
      return HttpResponse.json(paginate(rows, query.data.page, query.data.pageSize));
    }),
  );

const postIssues = (ctx: HandlerContext) =>
  http.post(base, ({ request }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'issues:write');
      const input = await readBody(request, IssueCreateSchema);
      const status = initialIssueStatus(input.status);
      const issue: Issue = { ...NULL_FIELDS, buildingCodes: [], ...input, status, id: ctx.newId() };
      await ctx.db.saveIssues([...(await ctx.db.issues()), issue]);
      return created(issue);
    }),
  );

const patchIssuesByIssueId = (ctx: HandlerContext) =>
  http.patch(`${base}/:issueId`, ({ request, params }) =>
    ctx.respond(async () => {
      requirePermission(await ctx.caller(request), 'issues:write');
      const update = await readBody(request, IssueUpdateSchema);
      const all = await ctx.db.issues();
      const current = all.find((i) => i.id === param(params, 'issueId'));
      if (current === undefined) throw notFound(`Issue "${param(params, 'issueId')}"`);
      if (update.status !== undefined) issueStatusActionFor(current.status, update.status);
      const next: Issue = { ...current, ...update };
      await ctx.db.saveIssues(all.map((i) => (i.id === next.id ? next : i)));
      return HttpResponse.json(next);
    }),
  );

export function issueHandlers(ctx: HandlerContext) {
  return [getIssues(ctx), postIssues(ctx), patchIssuesByIssueId(ctx)];
}
