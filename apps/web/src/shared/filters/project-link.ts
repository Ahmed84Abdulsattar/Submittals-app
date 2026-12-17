import type { ProjectSummary } from '@innovo/contracts';
import { sameProjectCode } from '@innovo/domain';
import { PROJECT_PARAM } from './project-choice-store';

/** The query parameter of the pages that can narrow to projects but show all of them without one. */
export const PROJECTS_PARAM = 'projectIds';

export interface LinkedPage {
  /** The query parameter the page reads its project from. */
  param: typeof PROJECT_PARAM | typeof PROJECTS_PARAM;
  /** What the page shows without the parameter: every project, one project, or the months that wait to be closed. */
  without: 'all' | 'one' | 'months';
}

const ONE: LinkedPage = { param: PROJECT_PARAM, without: 'one' };
const ALL: LinkedPage = { param: PROJECT_PARAM, without: 'all' };
const PORTFOLIO: LinkedPage = { param: PROJECTS_PARAM, without: 'all' };

/** The pages a link can open on a project. */
const LINKED_PAGES: Readonly<Record<string, LinkedPage>> = {
  '/': PORTFOLIO,
  '/subcontractors': PORTFOLIO,
  '/look-ahead': PORTFOLIO,
  '/submittals': ALL,
  '/submittals/corrections': ALL,
  '/progress': ONE,
  '/packages': ONE,
  '/updates': ALL,
  '/month-end': { param: PROJECT_PARAM, without: 'months' },
};

/** The page at this path, or null when its URL names no project. A subcontractor's page focuses on one project. */
export function linkedPageOf(pathname: string): LinkedPage | null {
  return LINKED_PAGES[pathname] ?? (/^\/subcontractors\/[^/]+$/.test(pathname) ? ALL : null);
}

/** The project a URL value names: by id, or by project code (`i128`, whatever the case). */
export function projectNamed<T extends Pick<ProjectSummary, 'id' | 'code'>>(projects: readonly T[], value: string): T | undefined {
  return projects.find((p) => p.id === value) ?? projects.find((p) => sameProjectCode(p.code, value));
}

/** The project values of a query string (`projectIds` may be repeated or comma separated). */
export function namedProjects(page: LinkedPage, params: URLSearchParams): string[] {
  const values = page.param === PROJECTS_PARAM ? params.getAll(PROJECTS_PARAM) : [params.get(PROJECT_PARAM) ?? ''];
  return values.flatMap((value) => value.split(',')).map((value) => value.trim()).filter((value) => value !== '');
}

export interface ResolvedLink {
  /** The query string to show instead. */
  params: URLSearchParams;
  /** The link named a project the caller cannot see, or that does not exist (the API does not say which). */
  missing: boolean;
  /** The projects now shown; empty when the page shows what it shows without a project. */
  shown: readonly ProjectSummary[];
}

/**
 * What a link becomes: project codes turn into ids, and projects the caller cannot see leave the URL. A page that shows
 * one project then opens on `fallback` (without the month of the link, which belongs to the project it named). Null when
 * the URL can stay as it is, which is every choice made in the app.
 */
export function resolveLink(
  page: LinkedPage,
  params: URLSearchParams,
  projects: readonly ProjectSummary[],
  fallback: ProjectSummary | undefined,
): ResolvedLink | null {
  const named = namedProjects(page, params);
  const found = named.map((value) => projectNamed(projects, value));
  if (found.every((project, i) => project?.id === named[i])) return null;
  const known = [...new Set(found.filter((project) => project !== undefined))];
  const missing = known.length === 0 || found.includes(undefined);
  const shown = known.length > 0 || page.without !== 'one' || fallback === undefined ? known : [fallback];
  const next = new URLSearchParams(params);
  if (missing) next.delete('month');
  next.delete(page.param);
  for (const project of shown) next.append(page.param, project.id);
  return { params: next, missing, shown };
}
