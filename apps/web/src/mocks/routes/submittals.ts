import {
  portfolioQueryFromParams,
  submittalQueryFromParams,
  type Submittal,
  type SubmittalListQuery,
  type SubmittalPage,
} from '@innovo/contracts';
import { refKeyOf } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { param, type HandlerContext } from '../context';
import { paginate, registerPredicate, sortSubmittals } from '../model/filters';
import { loadProjectData, settingsOf, type ProjectData } from '../model/project-data';
import { filesById, presentSubmittal, viewRows, type RowView } from '../model/rows';
import { MockProblem, fieldProblems, gone, notFound } from '../problem';

function presentAll(data: ProjectData, views: readonly RowView[]): Submittal[] {
  const settings = settingsOf(data.project);
  const files = filesById(data.files);
  return views.map((v) => presentSubmittal(v, settings, files));
}

async function findView(ctx: HandlerContext, data: ProjectData, id: string): Promise<RowView> {
  const view = viewRows(data, ctx.today()).find((v) => v.stored.id === id);
  if (view === undefined) throw notFound(`Submittal "${id}"`);
  return view;
}

function page(
  rows: Submittal[],
  query: Pick<SubmittalListQuery, 'sort' | 'page' | 'pageSize'>,
): SubmittalPage {
  return paginate(sortSubmittals(rows, query.sort), query.page, query.pageSize);
}

const getProjectsByProjectIdSubmittals = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/submittals', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const query = submittalQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const data = await loadProjectData(ctx.db, project);
      const views = viewRows(data, ctx.today()).filter(registerPredicate(query.data));
      return HttpResponse.json(page(presentAll(data, views), query.data));
    }),
  );

const getPortfolioSubmittals = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/submittals', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'submittals:read');
      const query = portfolioQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const ids = query.data.projectIds;
      const visible = (await ctx.db.projects()).filter(
        (p) =>
          p.status === 'ACTIVE' &&
          canSee(user, p) &&
          (ids === undefined || ids.length === 0 || ids.includes(p.id)),
      );
      const rows: Submittal[] = [];
      for (const project of visible) {
        const data = await loadProjectData(ctx.db, project);
        rows.push(
          ...presentAll(data, viewRows(data, ctx.today()).filter(registerPredicate(query.data))),
        );
      }
      return HttpResponse.json(page(rows, query.data));
    }),
  );

const getProjectsByProjectIdSubmittalsBySubmittalId = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/submittals/:submittalId', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const data = await loadProjectData(ctx.db, project);
      const view = await findView(ctx, data, param(params, 'submittalId'));
      return HttpResponse.json(presentAll(data, [view])[0]);
    }),
  );

const getProjectsByProjectIdSubmittalsBySubmittalIdRevisions = (ctx: HandlerContext) =>
  http.get('*/api/projects/:projectId/submittals/:submittalId/revisions', ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const data = await loadProjectData(ctx.db, project);
      const view = await findView(ctx, data, param(params, 'submittalId'));
      const { logType, submittalRef } = view.effective.row;
      const same = viewRows(data, ctx.today())
        .filter((v) => v.stored.removedAt === null)
        .filter(
          (v) =>
            v.effective.row.logType === logType &&
            refKeyOf(v.effective.row.submittalRef) === refKeyOf(submittalRef),
        )
        .sort(
          (a, b) =>
            a.effective.row.rev - b.effective.row.rev ||
            a.stored.createdAt.localeCompare(b.stored.createdAt),
        );
      return HttpResponse.json({ items: presentAll(data, same) });
    }),
  );

// Excel is the master: rows and revisions cannot be created or patched in the app (corrections only).
const rowsAreNotWritable = [
  http.post('*/api/projects/:projectId/submittals', () => gone()),
  http.patch('*/api/projects/:projectId/submittals/:submittalId', () => gone()),
  http.post('*/api/projects/:projectId/submittals/:submittalId/revisions', () => gone()),
];

export function submittalHandlers(ctx: HandlerContext) {
  return [
    getProjectsByProjectIdSubmittals(ctx),
    getPortfolioSubmittals(ctx),
    getProjectsByProjectIdSubmittalsBySubmittalId(ctx),
    getProjectsByProjectIdSubmittalsBySubmittalIdRevisions(ctx),
    ...rowsAreNotWritable,
  ];
}
