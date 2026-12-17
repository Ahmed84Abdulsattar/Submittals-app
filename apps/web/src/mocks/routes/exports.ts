import {
  LOG_TYPES,
  filtersFromParams,
  logTypeQueryFromParams,
  portfolioFiltersFromParams,
  type LogType,
  type Submittal,
} from '@innovo/contracts';
import { writeWorkbook } from '@innovo/importer';
import { http } from 'msw/http';
import { canSee, requirePermission } from '../auth';
import { param, type HandlerContext } from '../context';
import {
  portfolioRegisterSheets,
  registerSheets,
  snapshotSheets,
  summaryLines,
  type SheetData,
} from '../export/sheets';
import { downloadResponse } from '../download';
import { writePdf } from '../export/pdf';
import { changeLines, changeSheet, reportLines, reportSheet } from '../export/report';
import { registerPredicate, sortSubmittals } from '../model/filters';
import { changeSincePreviousMonth } from '../model/month-change';
import { loadProjectData, settingsOf } from '../model/project-data';
import { filesById, presentSubmittal, viewRows } from '../model/rows';
import { findSnapshot } from '../model/snapshots';
import { MockProblem, fieldProblems, notFound } from '../problem';
import type { StoredProject, StoredSnapshot } from '../stored';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const download = downloadResponse;

const prefixed = (logType: LogType, sheets: readonly SheetData[]): SheetData[] =>
  sheets.map((s) => ({ ...s, name: `${logType} ${s.name}`.slice(0, 31) }));

/** The closed snapshot of the one log type asked for (SD when absent, D40); 404 when that month is not closed. */
function snapshotToExport(
  all: readonly StoredSnapshot[],
  month: string,
  request: Request,
): StoredSnapshot[] {
  const query = logTypeQueryFromParams(new URL(request.url).searchParams);
  if (!query.success)
    throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(query.error));
  const found = findSnapshot(all, query.data.logType, month);
  if (found === null) throw notFound(`Closed ${query.data.logType} snapshot of ${month}`);
  return [found];
}

/** The newest frozen written report of the month, when there is one. */
async function frozenReport(ctx: HandlerContext, projectId: string, month: string) {
  const stored = (await ctx.db.all(projectId, 'monthReports')).find((r) => r.month === month);
  return stored?.versions[0] ?? null;
}

const base = '*/api/projects/:projectId';

const getProjectsByProjectIdExportsSubmittals = (ctx: HandlerContext) =>
  http.get(`${base}/exports/submittals`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'submittals:read');
      const filters = filtersFromParams(new URL(request.url).searchParams);
      if (!filters.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(filters.error));
      const data = await loadProjectData(ctx.db, project);
      const settings = settingsOf(project);
      const files = filesById(data.files);
      const rows: Submittal[] = viewRows(data, ctx.today())
        .filter(registerPredicate(filters.data))
        .map((v) => presentSubmittal(v, settings, files));
      const bytes = writeWorkbook(registerSheets(sortSubmittals(rows, filters.data.sort)));
      return download(bytes, XLSX_TYPE, `${project.code}-register.xlsx`);
    }),
  );

/** The Register on "All projects": one log type across the visible active projects, a leading Project column. */
const getPortfolioExportsSubmittals = (ctx: HandlerContext) =>
  http.get('*/api/portfolio/exports/submittals', ({ request }) =>
    ctx.respond(async () => {
      const user = await ctx.caller(request);
      requirePermission(user, 'submittals:read');
      const filters = portfolioFiltersFromParams(new URL(request.url).searchParams);
      if (!filters.success)
        throw new MockProblem('VALIDATION_FAILED', undefined, fieldProblems(filters.error));
      const ids = filters.data.projectIds ?? [];
      const visible = (await ctx.db.projects()).filter(
        (p) => p.status === 'ACTIVE' && canSee(user, p) && (ids.length === 0 || ids.includes(p.id)),
      );
      const rows: Submittal[] = [];
      for (const project of visible) {
        const data = await loadProjectData(ctx.db, project);
        const settings = settingsOf(project);
        const files = filesById(data.files);
        const views = viewRows(data, ctx.today()).filter(registerPredicate(filters.data));
        rows.push(...views.map((v) => presentSubmittal(v, settings, files)));
      }
      const codes = new Map(visible.map((p) => [p.id, p.code] as const));
      const sheets = portfolioRegisterSheets(sortSubmittals(rows, filters.data.sort), (id) => codes.get(id) ?? '');
      return download(writeWorkbook(sheets), XLSX_TYPE, `portfolio-${filters.data.logType}-register.xlsx`);
    }),
  );

const getProjectsByProjectIdSnapshotsByMonthExportXlsx = (ctx: HandlerContext) =>
  http.get(`${base}/snapshots/:month/export.xlsx`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const month = param(params, 'month');
      const all = await ctx.db.all(project.id, 'snapshots');
      const sheets = snapshotToExport(all, month, request).flatMap(({ snapshot, rows }) => {
        const change = changeSincePreviousMonth(all, { logType: snapshot.logType, month, tiles: snapshot.kpis.tiles });
        const extra = change === null ? [] : [changeSheet(month, change)];
        const [summary, ...details] = snapshotSheets(snapshot, rows, snapshot.kpis);
        return prefixed(snapshot.logType, [...(summary === undefined ? [] : [summary]), ...extra, ...details]);
      });
      const report = await frozenReport(ctx, project.id, month);
      if (report !== null) sheets.push(reportSheet(report));
      return download(writeWorkbook(sheets), XLSX_TYPE, `${project.code}-${month}.xlsx`);
    }),
  );

type Closed = { project: StoredProject; month: string; all: readonly StoredSnapshot[]; found: readonly StoredSnapshot[] };

/** The demo PDF: plain lines with the figures of the logs, the written report of the month once at the end. */
async function monthPdf(ctx: HandlerContext, { project, month, all, found }: Closed): Promise<Uint8Array> {
  const report = await frozenReport(ctx, project.id, month);
  return writePdf([
    `${project.code} - ${project.name}`,
    'Innovo - Submittals',
    '',
    ...found.flatMap(({ snapshot }) => {
      const change = changeSincePreviousMonth(all, { logType: snapshot.logType, month, tiles: snapshot.kpis.tiles });
      return [...summaryLines(snapshot), '', ...(change === null ? [] : changeLines(month, change))];
    }),
    ...(report === null ? [] : reportLines(report)),
  ]);
}

const getProjectsByProjectIdSnapshotsByMonthExportPdf = (ctx: HandlerContext) =>
  http.get(`${base}/snapshots/:month/export.pdf`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const month = param(params, 'month');
      const all = await ctx.db.all(project.id, 'snapshots');
      const bytes = await monthPdf(ctx, { project, month, all, found: snapshotToExport(all, month, request) });
      return download(bytes, 'application/pdf', `${project.code}-${month}.pdf`);
    }),
  );

/** Every closed log of the month in one file. */
const getProjectsByProjectIdSnapshotsByMonthReportPdf = (ctx: HandlerContext) =>
  http.get(`${base}/snapshots/:month/report.pdf`, ({ request, params }) =>
    ctx.respond(async () => {
      const { project } = await ctx.scope(request, param(params, 'projectId'), 'snapshot:read');
      const month = param(params, 'month');
      const all = await ctx.db.all(project.id, 'snapshots');
      const found = LOG_TYPES.map((logType) => findSnapshot(all, logType, month)).filter((s) => s !== null);
      if (found.length === 0) throw notFound(`Closed snapshot of ${month}`);
      return download(await monthPdf(ctx, { project, month, all, found }), 'application/pdf', `${project.code}-${month}-all-logs.pdf`);
    }),
  );

export function exportHandlers(ctx: HandlerContext) {
  return [
    getProjectsByProjectIdExportsSubmittals(ctx),
    getPortfolioExportsSubmittals(ctx),
    getProjectsByProjectIdSnapshotsByMonthExportXlsx(ctx),
    getProjectsByProjectIdSnapshotsByMonthExportPdf(ctx),
    getProjectsByProjectIdSnapshotsByMonthReportPdf(ctx),
  ];
}
