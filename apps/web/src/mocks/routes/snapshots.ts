import {
  CloseBaselineSchema,
  CloseMonthSchema,
  IsoMonthSchema,
  logTypeQueryFromParams,
  RecloseSnapshotSchema,
  snapshotQueryFromParams,
  snapshotRowQueryFromParams,
  type LogType,
} from '@innovo/contracts';
import { baselineMonths } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { created, param, readBody, type HandlerContext } from '../context';
import { paginate } from '../model/filters';
import { freezeMonth, openDraftDates, runMonthEnd } from '../model/month-reports';
import { monthsAwaitingClose } from '../model/months-awaiting-close';
import { portfolioSnapshot, type ProjectSnapshots } from '../model/portfolio-snapshot';
import { loadProjectData, type ProjectData } from '../model/project-data';
import {
  findSnapshot,
  logTypesOf,
  monthStatuses,
  versionsOf,
} from '../model/snapshots';
import { MockProblem, fieldProblems, methodNotAllowed, notFound } from '../problem';
import type { StoredProject, StoredUser } from '../stored';

function monthParam(params: Parameters<typeof param>[0]): string {
  const parsed = IsoMonthSchema.safeParse(param(params, 'month'));
  if (!parsed.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
  return parsed.data;
}

/** The one log type of a months / versions / portfolio snapshot query, SD when absent (D40). */
function logTypeOf(request: Request): LogType {
  const parsed = logTypeQueryFromParams(new URL(request.url).searchParams);
  if (!parsed.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
  return parsed.data.logType;
}

function closeOne(
  ctx: HandlerContext,
  user: StoredUser,
  project: StoredProject,
  month: string,
  reason: string | null,
  logTypes?: readonly LogType[],
) {
  return freezeMonth(ctx, { user, project, month, trigger: reason === null ? 'CLOSE' : 'RECLOSE', reason, logTypes });
}

async function portfolioData(ctx: HandlerContext, user: StoredUser): Promise<ProjectSnapshots[]> {
  const visible = (await ctx.db.projects()).filter((p) => p.status === 'ACTIVE' && canSee(user, p));
  return Promise.all(
    visible.map(async (p) => ({
      data: await loadProjectData(ctx.db, p),
      snapshots: await ctx.db.all(p.id, 'snapshots'),
    })),
  );
}

/** Projects with data that have no frozen version of `month` yet for every log type they have. */
const openFor =
  (month: string) =>
  (p: ProjectSnapshots): boolean =>
    logTypesOf(p.data).some((lt) => findSnapshot(p.snapshots, lt, month) === null);

const base = '*/api/projects/:projectId';

const getProjectsByProjectIdMonths = (ctx: HandlerContext) =>
  http.get(`${base}/months`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const data: ProjectData = await loadProjectData(ctx.db, project);
      const snapshots = await ctx.db.all(project.id, 'snapshots');
      return HttpResponse.json({
        items: monthStatuses(data, snapshots, ctx.today(), logTypeOf(request)),
      });
    }),
  );

const getProjectsByProjectIdSnapshotsByMonth = (ctx: HandlerContext) =>
  http.get(`${base}/snapshots/:month`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const month = monthParam(params);
      const query = snapshotQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const found = findSnapshot(
        await ctx.db.all(project.id, 'snapshots'),
        query.data.logType,
        month,
        query.data.version,
      );
      if (found === null) throw notFound(`Closed ${query.data.logType} snapshot of ${month}`);
      return HttpResponse.json(found.snapshot);
    }),
  );

const getProjectsByProjectIdSnapshotsByMonthVersions = (ctx: HandlerContext) =>
  http.get(`${base}/snapshots/:month/versions`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const month = monthParam(params);
      const logType = logTypeOf(request);
      const mine = (await ctx.db.all(project.id, 'snapshots'))
        .filter((s) => s.snapshot.month === month && s.snapshot.logType === logType)
        .sort((a, b) => a.snapshot.version - b.snapshot.version);
      return HttpResponse.json({ items: versionsOf(mine) });
    }),
  );

const getProjectsByProjectIdSnapshotsByMonthRows = (ctx: HandlerContext) =>
  http.get(`${base}/snapshots/:month/rows`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const month = monthParam(params);
      const query = snapshotRowQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      const found = findSnapshot(
        await ctx.db.all(project.id, 'snapshots'),
        query.data.logType,
        month,
        query.data.version,
      );
      if (found === null) throw notFound(`Closed ${query.data.logType} snapshot of ${month}`);
      return HttpResponse.json(paginate(found.rows, query.data.page, query.data.pageSize));
    }),
  );

const postProjectsByProjectIdSnapshotsByMonthClose = (ctx: HandlerContext) =>
  http.post(`${base}/snapshots/:month/close`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'snapshot:close',
      );
      const input = await readBody(request, CloseMonthSchema);
      const logTypes = input.logType === undefined ? undefined : [input.logType];
      return created({
        items: await closeOne(ctx, user, project, monthParam(params), null, logTypes),
      });
    }),
  );

const postProjectsByProjectIdMonthsBaseline = (ctx: HandlerContext) =>
  http.post(`${base}/months/baseline`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:close');
      const { upTo, reason } = await readBody(request, CloseBaselineSchema);
      const data = { data: await loadProjectData(ctx.db, project), snapshots: await ctx.db.all(project.id, 'snapshots') };
      const waiting = monthsAwaitingClose([data], ctx.today());
      const months = baselineMonths(waiting.map((w) => w.month), upTo, ctx.today());
      for (const month of months) {
        const logTypes = waiting.find((w) => w.month === month)?.logTypes;
        await freezeMonth(ctx, { user, project, month, trigger: 'BASELINE', reason, logTypes });
      }
      return created({ months });
    }),
  );

const postProjectsByProjectIdSnapshotsByMonthReclose = (ctx: HandlerContext) =>
  http.post(`${base}/snapshots/:month/reclose`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'snapshot:reclose',
      );
      const input = await readBody(request, RecloseSnapshotSchema);
      const logTypes = input.logType === undefined ? undefined : [input.logType];
      return created({
        items: await closeOne(ctx, user, project, monthParam(params), input.reason, logTypes),
      });
    }),
  );

const postPortfolioSnapshotsByMonthClose = (ctx: HandlerContext) =>
  http.post('*/api/portfolio/snapshots/:month/close', ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'snapshot:close');
      const month = monthParam(params);
      const open = (await portfolioData(ctx, user))
        .filter(openFor(month))
        .filter((p) => logTypesOf(p.data).length > 0);
      const done = [];
      for (const p of open) {
        const missing = logTypesOf(p.data).filter(
          (lt) => findSnapshot(p.snapshots, lt, month) === null,
        );
        done.push(...(await closeOne(ctx, user, p.data.project, month, null, missing)));
      }
      return created({ items: done });
    }),
  );

const getPortfolioSnapshotsByMonth = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/snapshots/:month', ({ request, params }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'snapshot:read');
      const month = monthParam(params);
      const logType = logTypeOf(request);
      const sum = portfolioSnapshot(await portfolioData(ctx, user), month, logType);
      // No visible project closed this log type for the month: nothing to sum (same 404 as the API).
      if (sum === null) throw notFound(`Closed ${logType} snapshot of ${month}`);
      return HttpResponse.json(sum);
    }),
  );

/** GET /months/awaiting-close (admin, D62): the "Needs your attention" list instead of the reminder e-mail. */
const getMonthsAwaitingClose = (ctx: HandlerContext) =>
  http.get('*/api/months/awaiting-close', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'snapshot:close');
      const active = (await ctx.db.projects()).filter((p) => p.status === 'ACTIVE' && canSee(user, p));
      await runMonthEnd(ctx, active);
      const drafts = await openDraftDates(ctx, active);
      return HttpResponse.json({
        items: monthsAwaitingClose(await portfolioData(ctx, user), ctx.today(), drafts),
      });
    }),
  );

// Closed months have no update or delete endpoints.
const closedMonthsAreReadOnly = [
  http.put(`${base}/snapshots/*`, () => methodNotAllowed('Closed months are read-only.')),
  http.patch(`${base}/snapshots/*`, () => methodNotAllowed('Closed months are read-only.')),
  http.delete(`${base}/snapshots/*`, () => methodNotAllowed('Closed months are read-only.')),
];

export function snapshotHandlers(ctx: HandlerContext) {
  return [
    getMonthsAwaitingClose(ctx),
    getProjectsByProjectIdMonths(ctx),
    getProjectsByProjectIdSnapshotsByMonth(ctx),
    getProjectsByProjectIdSnapshotsByMonthVersions(ctx),
    getProjectsByProjectIdSnapshotsByMonthRows(ctx),
    postProjectsByProjectIdMonthsBaseline(ctx),
    postProjectsByProjectIdSnapshotsByMonthClose(ctx),
    postProjectsByProjectIdSnapshotsByMonthReclose(ctx),
    postPortfolioSnapshotsByMonthClose(ctx),
    getPortfolioSnapshotsByMonth(ctx),
    ...closedMonthsAreReadOnly,
  ];
}
