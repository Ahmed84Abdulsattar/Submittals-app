import {
  filtersFromParams,
  portfolioFiltersFromParams,
  subcontractorQueryFromParams,
} from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { param, type HandlerContext } from '../context';
import { buildKpiSummary } from '../model/kpis';
import { loadProjectData, type ProjectData } from '../model/project-data';
import { buildSubcontractorDirectory, buildSubcontractorProfile } from '../model/subcontractors';
import { MockProblem, fieldProblems, notFound } from '../problem';
import type { StoredUser } from '../stored';

const getProjectsByProjectIdKpis = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/kpis', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'kpis:read');
      const filters = filtersFromParams(new URL(request.url).searchParams);
      if (!filters.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(filters.error));
      const data = await loadProjectData(ctx.db, project);
      return HttpResponse.json(
        buildKpiSummary({
          projects: [data],
          filters: filters.data,
          today: ctx.today(),
          portfolio: false,
        }),
      );
    }),
  );

/** ACTIVE projects the caller may see, narrowed to `projectIds` when given (unknown ids are ignored, never an error). */
async function portfolioProjects(
  ctx: HandlerContext,
  user: StoredUser,
  projectIds: readonly string[] | undefined,
): Promise<ProjectData[]> {
  const wanted = (await ctx.db.projects()).filter(
    (p) =>
      p.status === 'ACTIVE' &&
      canSee(user, p) &&
      (projectIds === undefined || projectIds.length === 0 || projectIds.includes(p.id)),
  );
  return Promise.all(wanted.map((p) => loadProjectData(ctx.db, p)));
}

const getPortfolioKpis = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/kpis', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'kpis:read');
      const parsed = portfolioFiltersFromParams(new URL(request.url).searchParams);
      if (!parsed.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
      const { projectIds, ...filters } = parsed.data;
      const projects = await portfolioProjects(ctx, user, projectIds);
      return HttpResponse.json(
        buildKpiSummary({ projects, filters, today: ctx.today(), portfolio: true }),
      );
    }),
  );

/** The caller (kpis:read), the projects in scope and the query of a subcontractor page (D42). */
async function subcontractorScope(ctx: HandlerContext, request: Request) {
  const user = await ctx.caller(request);
  requirePermission(user, 'kpis:read');
  const parsed = subcontractorQueryFromParams(new URL(request.url).searchParams);
  if (!parsed.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
  const { projectIds, ...query } = parsed.data;
  const projects = await portfolioProjects(ctx, user, projectIds);
  return { projects, query, today: ctx.today() };
}

const getPortfolioSubcontractors = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/subcontractors', ({ request }) =>
    ctx.respond(async () =>
      HttpResponse.json(buildSubcontractorDirectory(await subcontractorScope(ctx, request))),
    ),
  );

const getPortfolioSubcontractorsByKey = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/subcontractors/:subcontractorKey', ({ request, params }) =>
    ctx.respond(async () => {
      const key = param(params, 'subcontractorKey');
      const profile = buildSubcontractorProfile(await subcontractorScope(ctx, request), key);
      if (profile === null) throw notFound(`Subcontractor "${key}"`);
      return HttpResponse.json(profile);
    }),
  );

export function kpiHandlers(ctx: HandlerContext) {
  return [
    getProjectsByProjectIdKpis(ctx),
    getPortfolioKpis(ctx),
    getPortfolioSubcontractors(ctx),
    getPortfolioSubcontractorsByKey(ctx),
  ];
}
