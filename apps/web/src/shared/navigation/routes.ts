import type { LogType } from '@innovo/contracts';
import { PROJECT_PARAM } from '../filters/project-choice-store';
import { DEFAULT_LOG_TYPE, buildReportParams, projectFilters, type ReportFilters } from '../filters/report-filters';

/**
 * The one place that builds the app's internal links: a page's path and query parameters are written here only, so a
 * renamed parameter or route changes in one file.
 */

/** The query parameter of the submittal open in the register's drawer. */
export const OPEN_PARAM = 'open';

const withQuery = (path: string, params: URLSearchParams): string => {
  const query = params.toString();
  return query ? `${path}?${query}` : path;
};

export interface RegisterLink {
  /** One project, or every project (null or left out, D49). */
  projectId?: string | null;
  /** The log; else the one of `filters`, else Shop Drawings (left out of the URL). */
  logType?: LogType;
  /** The page's report filters (dimensions, dates); their project is not used, `projectId` is. */
  filters?: ReportFilters;
  /** Register-only parameters on top (status letters, flags, a location), already in their URL form. */
  more?: Readonly<Record<string, string>>;
  /** The submittal whose drawer opens. */
  openId?: string | null;
}

/** The register on a project (or all) and one log, narrowed as asked, optionally with one submittal open. */
export function registerHref({ projectId = null, logType, filters, more = {}, openId = null }: RegisterLink = {}): string {
  const start = new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId });
  const shared = filters === undefined ? {} : projectFilters(filters);
  const params = buildReportParams(start, { ...shared, logType: logType ?? filters?.logType ?? DEFAULT_LOG_TYPE });
  for (const [key, value] of Object.entries(more)) params.set(key, value);
  if (openId !== null) params.set(OPEN_PARAM, openId);
  return withQuery('/submittals', params);
}

/** The Import hub with its upload dialog open (the command palette's "Upload Excel"); the page drops the parameter. */
export const uploadHref = (): string => withQuery('/import', new URLSearchParams({ upload: '1' }));

/** The page of one uploaded or synced file. */
export const fileHref = (id: string): string => `/import/files/${encodeURIComponent(id)}`;

/** The Files page, all of them or only the files with one status (the rest of a list that shows the newest five). */
export const filesHref = (status?: string): string =>
  withQuery('/import/files', new URLSearchParams(status === undefined ? {} : { status }));

/** The Corrections page of one project, or of every project (null). */
export const correctionsHref = (projectId: string | null): string =>
  withQuery('/submittals/corrections', new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId }));

/** The query parameter of how far back the Log changes page looks. */
export const UPDATES_PERIOD_PARAM = 'period';

/** Log changes on one log (always written), of one project or of every project, over a period if given. */
export function updatesHref({ projectId = null, logType, period }: { projectId?: string | null; logType: LogType; period?: string }): string {
  const params = new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId });
  params.set('logType', logType);
  if (period !== undefined) params.set(UPDATES_PERIOD_PARAM, period);
  return withQuery('/updates', params);
}

/** Progress of one project, on one month (a closed month opens its frozen report) or the default one. */
export const progressHref = (projectId: string, month?: string): string =>
  withQuery('/progress', new URLSearchParams({ [PROJECT_PARAM]: projectId, ...(month === undefined ? {} : { month }) }));

/** The Month-end page opened on one project and month: where that month is closed. */
export const monthEndHref = (projectId: string, month: string): string =>
  withQuery('/month-end', new URLSearchParams({ [PROJECT_PARAM]: projectId, month }));

/** The log and dates a subcontractor's pages carry from one to the other (the other filters stay on the list). */
export type SubcontractorView = Pick<ReportFilters, 'logType' | 'from' | 'to'>;

const subcontractorParams = (start: URLSearchParams, { logType, from, to }: SubcontractorView): URLSearchParams =>
  buildReportParams(start, { logType, from, to });

/** The Subcontractors list, on the log and dates given. */
export const subcontractorsHref = (view: SubcontractorView): string =>
  withQuery('/subcontractors', subcontractorParams(new URLSearchParams(), view));

/** A subcontractor's page (D42), on the log and dates given, opened on one project if one is chosen. */
export function subcontractorHref(key: string, view: SubcontractorView, projectId: string | null = null): string {
  const start = new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId });
  return withQuery(`/subcontractors/${encodeURIComponent(key)}`, subcontractorParams(start, view));
}

/** Any page on one project (`?project=<id>`), e.g. where a finished import leads. */
export const withProjectHref = (path: string, projectId: string): string =>
  withQuery(path, new URLSearchParams({ [PROJECT_PARAM]: projectId }));

/** A project's dashboard, on a log (D40: the log travels in the URL; Shop Drawings, the default, is left out). */
export function projectHref(code: string, logType: LogType = DEFAULT_LOG_TYPE): string {
  return withQuery(`/projects/${encodeURIComponent(code)}`, buildReportParams(new URLSearchParams(), { logType }));
}

/** A project's settings page (administrators). */
export const projectSettingsHref = (code: string): string => `/projects/${encodeURIComponent(code)}/settings`;

/**
 * The project code of a dashboard path `/projects/<code>` (null for any other path, the settings page included). A
 * project switch on the dashboard writes the new path in the browser (D55), so pages read the code from the pathname.
 */
export function projectCodeOf(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}
