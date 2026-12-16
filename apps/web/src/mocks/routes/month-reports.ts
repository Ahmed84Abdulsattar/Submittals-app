import { IsoMonthSchema, SaveMonthReportSchema } from '@innovo/contracts';
import { MonthNotEndedError, assertReportTextChange, monthOf } from '@innovo/domain';
import { http, HttpResponse } from 'msw/http';
import { permissionsOf } from '../auth';
import { param, readBody, type HandlerContext } from '../context';
import { monthReport, saveReportText } from '../model/month-reports';
import { MockProblem, fieldProblems, notFound } from '../problem';

const path = '*/api/projects/:projectId/month-reports/:month';

function monthParam(params: Parameters<typeof param>[0]): string {
  const parsed = IsoMonthSchema.safeParse(param(params, 'month'));
  if (!parsed.success) throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(parsed.error));
  return parsed.data;
}

const getMonthReport = (ctx: HandlerContext) =>
  http.get(path, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const month = monthParam(params);
      const report = await monthReport(ctx, project, month, permissionsOf(user.role).includes('snapshot:close'));
      if (report === null) throw notFound(`Month-end report of ${month}`);
      return HttpResponse.json(report);
    }),
  );

const putMonthReport = (ctx: HandlerContext) =>
  http.put(path, ({ request, params }) =>
    ctx.respond(async () => {
      const { user, project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:close');
      const month = monthParam(params);
      const input = await readBody(request, SaveMonthReportSchema);
      if (month > monthOf(ctx.today())) throw new MonthNotEndedError(month);
      const frozen = (await monthReport(ctx, project, month, true))?.state === 'FROZEN';
      const reason = input.reason ?? null;
      assertReportTextChange(frozen, reason);
      await saveReportText(ctx, { user, project, month, text: input.text, reason }, frozen);
      return HttpResponse.json(await monthReport(ctx, project, month, true));
    }),
  );

export function monthReportHandlers(ctx: HandlerContext) {
  return [getMonthReport(ctx), putMonthReport(ctx)];
}
