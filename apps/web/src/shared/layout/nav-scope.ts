import { LOG_TYPES, type LogType } from '@innovo/contracts';
import { SCOPE_KEY } from '../filters/project-choice-store';

/**
 * What the user is looking at, carried from page to page by the side panel (ADR-0026): the project (null = every
 * project, or none chosen yet) and the log (null = not chosen yet, the pages then open on Shop Drawings).
 */
export interface NavScope {
  projectId: string | null;
  logType: LogType | null;
}

export const NO_SCOPE: NavScope = { projectId: null, logType: null };

interface ScopedPage {
  /** The query parameter the page reads its project from. */
  param: 'project' | 'projectIds';
  /** Without the parameter the page shows every project (true) or the project it remembers (false). */
  allWithout: boolean;
}

/** The pages that show one project (or all of them) and one log. Every other page has no scope and changes none. */
const SCOPED_PAGES: Readonly<Record<string, ScopedPage>> = {
  '/': { param: 'projectIds', allWithout: true },
  '/subcontractors': { param: 'projectIds', allWithout: true },
  '/look-ahead': { param: 'projectIds', allWithout: true },
  '/submittals': { param: 'project', allWithout: true },
  '/progress': { param: 'project', allWithout: false },
  '/packages': { param: 'project', allWithout: false },
  '/updates': { param: 'project', allWithout: false },
};

const DEFAULT_LOG: LogType = 'SD';

const isLogType = (value: unknown): value is LogType => (LOG_TYPES as readonly unknown[]).includes(value);

/** The code of a project dashboard path `/projects/<code>`, else null. */
export function dashboardCodeOf(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

function logOf(params: URLSearchParams): LogType {
  const values = params.getAll('logType').flatMap((value) => value.split(','));
  return values.find(isLogType) ?? DEFAULT_LOG;
}

/**
 * The scope after looking at the page in view: a scoped page says which project and log it shows, any other page keeps
 * what was remembered. `idOfCode` resolves a project dashboard's code (undefined while the project list loads).
 */
export function scopeOfPage(
  pathname: string,
  params: URLSearchParams,
  remembered: NavScope,
  idOfCode: (code: string) => string | undefined = () => undefined,
): NavScope {
  const code = dashboardCodeOf(pathname);
  if (code !== null) return { projectId: idOfCode(code) ?? remembered.projectId, logType: logOf(params) };
  const page = SCOPED_PAGES[pathname];
  if (page === undefined) return remembered;
  const named = params.get(page.param)?.split(',')[0] || null;
  const projectId = named ?? (page.allWithout ? null : remembered.projectId);
  return { projectId, logType: logOf(params) };
}

/** The link to a page, opened on the project and log in view. Pages without a scope keep their plain link. */
export function scopedHref(href: string, scope: NavScope): string {
  const page = SCOPED_PAGES[href];
  if (page === undefined) return href;
  const params = new URLSearchParams();
  if (scope.projectId !== null) params.set(page.param, scope.projectId);
  if (scope.logType !== null && scope.logType !== DEFAULT_LOG) params.set('logType', scope.logType);
  const query = params.toString();
  return query ? `${href}?${query}` : href;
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
    const { projectId, logType } = value as Record<string, unknown>;
    return { projectId: typeof projectId === 'string' && projectId !== '' ? projectId : null, logType: isLogType(logType) ? logType : null };
  } catch {
    return NO_SCOPE;
  }
}

export function writeStoredScope(scope: NavScope): void {
  window.sessionStorage.setItem(SCOPE_KEY, JSON.stringify(scope));
}
