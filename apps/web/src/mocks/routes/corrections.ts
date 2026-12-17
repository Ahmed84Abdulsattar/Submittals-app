import {
  CreateCorrectionSchema,
  ResolveCorrectionSchema,
  WithdrawCorrectionSchema,
  correctionQueryFromParams,
} from '@innovo/contracts';
import { http, HttpResponse } from 'msw/http';
import { created, param, readBody, type HandlerContext } from '../context';
import { createCorrection, listCorrections, loadCorrections, resolve, withdraw } from '../model/corrections';
import { MockProblem, fieldProblems, notFound } from '../problem';

const base = '*/api/projects/:projectId';

const postProjectsByProjectIdSubmittalsBySubmittalIdCorrections = (ctx: HandlerContext) =>
  http.post(`${base}/submittals/:submittalId/corrections`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'submittal:correct',
      );
      const input = await readBody(request, CreateCorrectionSchema);
      const row = (await ctx.db.all(project.id, 'rows')).find(
        (r) => r.id === param(params, 'submittalId'),
      );
      if (row === undefined) throw notFound(`Submittal "${param(params, 'submittalId')}"`);
      return created(await createCorrection(ctx, user, project.id, row, input));
    }),
  );

const getProjectsByProjectIdSubmittalsBySubmittalIdCorrections = (ctx: HandlerContext) =>
  http.get(`${base}/submittals/:submittalId/corrections`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const submittalId = param(params, 'submittalId');
      const loaded = await loadCorrections(ctx, [project.id]);
      const own = loaded.all.filter((c) => c.submittalId === submittalId);
      return HttpResponse.json(listCorrections({ ...loaded, all: own }, { pageSize: 200 }));
    }),
  );

const getProjectsByProjectIdCorrections = (ctx: HandlerContext) =>
  http.get(`${base}/corrections`, ({ request, params }) =>
    ctx.respond(async () => {
      const query = correctionQueryFromParams(new URL(request.url).searchParams);
      if (!query.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
      // The conflict review list is the Technical Manager's; the audit trail is readable by everyone with access.
      const wantsReview = query.data.status?.includes('CONFLICT') === true;
      const { project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        wantsReview ? 'submittal:correct' : 'submittals:read',
      );
      return HttpResponse.json(listCorrections(await loadCorrections(ctx, [project.id]), query.data));
    }),
  );

const postProjectsByProjectIdCorrectionsByCorrectionIdWithdraw = (ctx: HandlerContext) =>
  http.post(`${base}/corrections/:correctionId/withdraw`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'submittal:correct',
      );
      const input = await readBody(request, WithdrawCorrectionSchema);
      return HttpResponse.json(
        await withdraw(ctx, user, project.id, param(params, 'correctionId'), input),
      );
    }),
  );

const postProjectsByProjectIdCorrectionsByCorrectionIdResolve = (ctx: HandlerContext) =>
  http.post(`${base}/corrections/:correctionId/resolve`, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(
        request,
        param(params, 'projectId'),
        'submittal:correct',
      );
      const input = await readBody(request, ResolveCorrectionSchema);
      return HttpResponse.json(
        await resolve(ctx, user, project.id, param(params, 'correctionId'), input),
      );
    }),
  );

export function correctionHandlers(ctx: HandlerContext) {
  return [
    postProjectsByProjectIdSubmittalsBySubmittalIdCorrections(ctx),
    getProjectsByProjectIdSubmittalsBySubmittalIdCorrections(ctx),
    getProjectsByProjectIdCorrections(ctx),
    postProjectsByProjectIdCorrectionsByCorrectionIdWithdraw(ctx),
    postProjectsByProjectIdCorrectionsByCorrectionIdResolve(ctx),
  ];
}
