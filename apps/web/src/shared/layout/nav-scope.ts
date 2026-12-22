import type { LogType, ProjectSummary } from '@innovo/contracts';
import { PROJECT_PARAM, SCOPE_KEY } from '../filters/project-choice-store';
import { projectNamed } from '../filters/project-link';
import { DEFAULT_LOG_TYPE, LEGACY_PROJECTS_PARAM, isLogType, logTypeFromParams } from '../filters/report-filters';
import { hrefOf, projectCodeOf, projectHref } from '../navigation';

/**
 * What the user is looking at (ADR-0026), chosen in the scope bar and carried from page to page by the side panel: the
 * project (null = All projects) with its code (the dashboard's address), and the log (null = not chosen yet, the pages
 * then open on Shop Drawings).
 */
export interface NavScope {
  projectId: string | null;
  projectCode: string | null;
  logType: LogType | null;
}

export const NO_SCOPE: NavScope = { projectId: null, projectCode: null, logType: null };

/** The projects the scope is looked up in (id from a dashboard's code, code from a page's id). */
export type ScopeProjects = readonly Pick<ProjectSummary, 'id' | 'code'>[];

/**
 * The pages in the scope bar's scope, with the URL parameters that belong to the project and log in view: they go when
 * either changes (the open row, the page of a list, the month of a report). Every other page has no scope.
 */
const SCOPED_PAGES: Readonly<Record<string, readonly string[]>> = {
  '/': [],
  '/submittals': ['page', 'open'],
  '/look-ahead': [],
  '/packages': [],
  '/subcontractors': [],
  '/progress': ['month', 'compare', 'version'],
  '/updates': ['kind', 'q', 'page'],
};

/** Location filters belong to the Shop Drawing template; the Material log has none (ADR-0007). */
const LOCATION_PARAMS = ['location1', 'location2', 'location3'];

const isDashboard = (pathname: string): boolean => pathname === '/' || projectCodeOf(pathname) !== null;

/** True on the pages that show the scope bar: the dashboards and the report pages of one project or all. */
export const isScopedPage = (pathname: string): boolean => pathname in SCOPED_PAGES || projectCodeOf(pathname) !== null;

/** The project a URL names: `project`, else an old link's `projectIds` (its first value). */
export function projectParamOf(params: URLSearchParams): string | null {
  const value = params.get(PROJECT_PARAM) || params.get(LEGACY_PROJECTS_PARAM);
  return value?.split(',')[0]?.trim() || null;
}

function scopeOfProject(value: string | null, projects: ScopeProjects): Pick<NavScope, 'projectId' | 'projectCode'> {
  const project = value === null ? undefined : projectNamed(projects, value);
  return { projectId: project?.id ?? value, projectCode: project?.code ?? null };
}

/**
 * The scope after looking at the page in view: a scoped page says which project and log it shows (`/` is always All
 * projects), any other page keeps what was remembered. A project dashboard names its project by code; until the project
 * list knows it, the remembered project stays.
 */
export function scopeOfPage(pathname: string, params: URLSearchParams, remembered: NavScope, projects: ScopeProjects = []): NavScope {
  const logType = logTypeFromParams(params);
  const code = projectCodeOf(pathname);
  if (code !== null) {
    const project = projectNamed(projects, code);
    return project ? { projectId: project.id, projectCode: project.code, logType } : { ...remembered, logType };
  }
  if (!(pathname in SCOPED_PAGES)) return remembered;
  if (pathname === '/') return { projectId: null, projectCode: null, logType };
  return { ...scopeOfProject(projectParamOf(params), projects), logType };
}

/** The log as a URL parameter: Shop Drawings, the default, is left out. */
function setLog(params: URLSearchParams, logType: LogType | null): void {
  if (logType === null || logType === DEFAULT_LOG_TYPE) params.delete('logType');
  else params.set('logType', logType);
}

/**
 * The link to a page, opened on the project and log in view. The Dashboard of one project is that project's dashboard
 * `/projects/<code>` (one dashboard per scope). Pages without a scope keep their plain link.
 */
export function scopedHref(href: string, scope: NavScope): string {
  if (href === '/' && scope.projectCode !== null) return projectHref(scope.projectCode, scope.logType ?? DEFAULT_LOG_TYPE);
  if (!(href in SCOPED_PAGES)) return href;
  const params = new URLSearchParams();
  if (scope.projectId !== null && href !== '/') params.set(PROJECT_PARAM, scope.projectId);
  setLog(params, scope.logType);
  return hrefOf(href, params);
}

/** A choice in the scope bar: another project (`''` = All projects) or another log. */
export type ScopeChange = { projectId: string } | { logType: LogType };

/** A dashboard choice: All projects is `/`, one project its own dashboard; the log keeps the page's filters. */
function dashboardChange(pathname: string, params: URLSearchParams, change: ScopeChange, projects: ScopeProjects): string {
  if ('projectId' in change) {
    const logType = logTypeFromParams(params);
    const project = projects.find((p) => p.id === change.projectId);
    if (project !== undefined) return projectHref(project.code, logType);
    const all = new URLSearchParams();
    setLog(all, logType);
    return hrefOf('/', all);
  }
  return hrefOf(pathname, withLog(params, change.logType));
}

function withLog(params: URLSearchParams, logType: LogType): URLSearchParams {
  const next = new URLSearchParams(params);
  setLog(next, logType);
  if (logType === 'MS') for (const key of LOCATION_PARAMS) next.delete(key);
  return next;
}

export interface ScopeChangeOptions {
  /**
   * The change is the app's, not the person's: the log moved to the one the project has (D45). The page's own state
   * (an open row, a page number, the month a link asked for) is kept; only the log changes.
   */
  keepPageState?: boolean;
}

/**
 * The URL after a choice in the scope bar. On a dashboard the project picks the dashboard. Elsewhere the project
 * (`project`, an old `projectIds` goes) or the log changes in place, the page's other filters stay, and what belonged to
 * the previous project or log (an open row, a page number, a month) goes, unless `keepPageState`.
 */
export function scopeChangeHref(
  pathname: string,
  search: string,
  change: ScopeChange,
  projects: ScopeProjects,
  options: ScopeChangeOptions = {},
): string {
  const params = new URLSearchParams(search);
  if (isDashboard(pathname)) return dashboardChange(pathname, params, change, projects);
  let next = params;
  if ('projectId' in change) {
    next = new URLSearchParams(params);
    next.delete(LEGACY_PROJECTS_PARAM);
    if (change.projectId === '') next.delete(PROJECT_PARAM);
    else next.set(PROJECT_PARAM, change.projectId);
  } else next = withLog(params, change.logType);
  if (options.keepPageState !== true) for (const key of SCOPED_PAGES[pathname] ?? []) next.delete(key);
  return hrefOf(pathname, next);
}

/** The scope as kept for this browser tab (a string, so it can be compared between renders); null when none. */
export function readStoredScope(): string | null {
  return window.sessionStorage.getItem(SCOPE_KEY);
}

export function parseStoredScope(raw: string | null): NavScope {
  if (raw === null) return NO_SCOPE;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return NO_SCOPE;
    const { projectId, projectCode, logType } = value as Record<string, unknown>;
    const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
    return { projectId: text(projectId), projectCode: text(projectCode), logType: isLogType(logType) ? logType : null };
  } catch {
    return NO_SCOPE;
  }
}

export function writeStoredScope(scope: NavScope): void {
  window.sessionStorage.setItem(SCOPE_KEY, JSON.stringify(scope));
}
