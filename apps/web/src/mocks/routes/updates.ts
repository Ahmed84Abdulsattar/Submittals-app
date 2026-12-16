import { dataChecksQueryFromParams, updatesQueryFromParams } from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { param, type HandlerContext } from '../context';
import { loadProjectData } from '../model/project-data';
import { dataChecksFor, updatesOf } from '../model/updates';
import { fieldProblems } from '../problem';

const getUpdates = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/updates', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const query = updatesQueryFromParams(new URL(request.url).searchParams);
      if (!query.success) throw fieldProblems(query.error);
      const [data, changes] = await Promise.all([loadProjectData(ctx.db, project), ctx.db.all(project.id, 'changes')]);
      return HttpResponse.json(updatesOf(data, changes, query.data, { nowIso: ctx.nowIso(), today: ctx.today() }));
    }),
  );

const getDataChecks = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/data-checks', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const query = dataChecksQueryFromParams(new URL(request.url).searchParams);
      if (!query.success) throw fieldProblems(query.error);
      return HttpResponse.json(dataChecksFor(await loadProjectData(ctx.db, project), query.data, ctx.today()));
    }),
  );

/** What the Excel files changed and what is wrong in them (docs/05 section 18). */
export const updatesHandlers = (ctx: HandlerContext) => [getUpdates(ctx), getDataChecks(ctx)];
