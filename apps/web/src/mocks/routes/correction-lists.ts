import {
  correctionFiltersFromParams,
  portfolioCorrectionFiltersFromParams,
  portfolioCorrectionQueryFromParams,
  type CorrectionFilters,
  type CorrectionStatus,
} from '@innovo/contracts';
import { correctionsSheet, writeWorkbook } from '@innovo/importer';
import { http, HttpResponse } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { param, type HandlerContext } from '../context';
import { downloadResponse } from '../download';
import { listCorrections, loadCorrections, matchingCorrections } from '../model/corrections';
import { MockProblem, fieldProblems } from '../problem';
import type { StoredProject } from '../stored';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Parsed<T> = { success: true; data: T } | { success: false; error: Parameters<typeof fieldProblems>[0] };

function read<T>(request: Request, parse: (params: URLSearchParams) => Parsed<T>): T {
  const query = parse(new URL(request.url).searchParams);
  if (!query.success) throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
  return query.data;
}

/** The conflict review list is the Technical Manager's, also across projects. */
const permissionFor = (status: readonly CorrectionStatus[] | undefined) =>
  status?.includes('CONFLICT') === true ? 'submittal:correct' : 'submittals:read';

/** The active projects the caller may see, narrowed to `wanted` when it names any. */
async function visible(ctx: HandlerContext, request: Request, status: readonly CorrectionStatus[] | undefined, wanted: readonly string[] = []) {
  const user = await ctx.caller(request);
  requirePermission(user, permissionFor(status));
  const projects = (await ctx.db.projects()).filter((p) => p.status === 'ACTIVE' && canSee(user, p));
  return projects.filter((p) => wanted.length === 0 || wanted.includes(p.id));
}

async function workbook(ctx: HandlerContext, projects: readonly StoredProject[], filters: CorrectionFilters) {
  const lines = matchingCorrections(await loadCorrections(ctx, projects.map((p) => p.id)), filters);
  const codes = new Map(projects.map((p) => [p.id, p.code] as const));
  return downloadResponse(writeWorkbook([correctionsSheet(lines, (id) => codes.get(id) ?? '')]), XLSX_TYPE, 'corrections.xlsx');
}

/** The Corrections page: the list across projects, and the .xlsx of one project or of all. */
export function correctionListHandlers(ctx: HandlerContext) {
  return [
    http.get('*/api/portfolio/corrections', ({ request }) =>
      ctx.respond(async () => {
        const query = read(request, portfolioCorrectionQueryFromParams);
        const projects = await visible(ctx, request, query.status, query.projectIds);
        return HttpResponse.json(listCorrections(await loadCorrections(ctx, projects.map((p) => p.id)), query));
      }),
    ),
    http.get('*/api/portfolio/exports/corrections', ({ request }) =>
      ctx.respond(async () => {
        const filters = read(request, portfolioCorrectionFiltersFromParams);
        return workbook(ctx, await visible(ctx, request, filters.status, filters.projectIds), filters);
      }),
    ),
    http.get('*/api/projects/:projectId/exports/corrections', ({ request, params }) =>
      ctx.respond(async () => {
        const filters = read(request, correctionFiltersFromParams);
        const { project } = await ctx.scope(request, param(params, 'projectId'), permissionFor(filters.status));
        return workbook(ctx, [project], filters);
      }),
    ),
  ];
}
