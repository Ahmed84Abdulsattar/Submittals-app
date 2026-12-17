import { dataChecksQueryFromParams, portfolioUpdatesQueryFromParams, updatesQueryFromParams } from '@innovo/contracts';
import { sumUpdates } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { param, type HandlerContext } from '../context';
import { loadProjectData } from '../model/project-data';
import { dataChecksFor, updateCountsOf, updatesOf } from '../model/updates';
import { MockProblem, fieldProblems } from '../problem';

const getUpdates = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/updates', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const query = updatesQueryFromParams(new URL(request.url).searchParams);
      if (!query.success) throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const [data, changes] = await Promise.all([loadProjectData(ctx.db, project), ctx.db.all(project.id, 'changes')]);
      return HttpResponse.json(updatesOf(data, changes, query.data, { nowIso: ctx.nowIso(), today: ctx.today() }));
    }),
  );

const getPortfolioUpdates = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/updates', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'submittals:read');
      const query = portfolioUpdatesQueryFromParams(new URL(request.url).searchParams);
      if (!query.success) throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const moment = { nowIso: ctx.nowIso(), today: ctx.today() };
      const projects = [];
      for (const project of (await ctx.db.projects()).filter((p) => p.status === 'ACTIVE' && canSee(user, p))) {
        const [data, changes] = await Promise.all([loadProjectData(ctx.db, project), ctx.db.all(project.id, 'changes')]);
        projects.push(updateCountsOf(data, changes, query.data, moment));
      }
      const lines = projects.filter((p) => p !== null).sort((a, b) => a.code.localeCompare(b.code));
      return HttpResponse.json({ ...query.data, total: sumUpdates(lines), projects: lines });
    }),
  );

const getDataChecks = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/data-checks', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const query = dataChecksQueryFromParams(new URL(request.url).searchParams);
      if (!query.success) throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      return HttpResponse.json(dataChecksFor(await loadProjectData(ctx.db, project), query.data, ctx.today()));
    }),
  );

/** What the Excel files changed and what is wrong in them (docs/05 section 18). */
export const updatesHandlers = (ctx: HandlerContext) => [getUpdates(ctx), getPortfolioUpdates(ctx), getDataChecks(ctx)];
