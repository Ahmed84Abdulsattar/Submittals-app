import type { ProjectSummary } from '@innovo/contracts';
import { sameProjectCode } from '@innovo/domain';
import { PROJECT_PARAM } from './project-choice-store';
import { LEGACY_PROJECTS_PARAM } from './report-filters';

export interface LinkedPage {
  /** What the page shows without a project: every project, the "Choose a project" state, or the months to close. */
  without: 'all' | 'one' | 'months';
}

const ONE: LinkedPage = { without: 'one' };
const ALL: LinkedPage = { without: 'all' };

/** The pages a link can open on a project; each reads it from `project` (an old link's `projectIds` still counts). */
const LINKED_PAGES: Readonly<Record<string, LinkedPage>> = {
  '/': ALL,
  '/subcontractors': ALL,
  '/look-ahead': ALL,
  '/submittals': ALL,
  '/submittals/corrections': ALL,
  '/progress': ONE,
  '/packages': ONE,
  '/updates': ALL,
  '/month-end': { without: 'months' },
};

/** The page at this path, or null when its URL names no project. A subcontractor's page focuses on one project. */
export function linkedPageOf(pathname: string): LinkedPage | null {
  return LINKED_PAGES[pathname] ?? (/^\/subcontractors\/[^/]+$/.test(pathname) ? ALL : null);
}

/** The project a URL value names: by id, or by project code (`i128`, whatever the case). */
export function projectNamed<T extends Pick<ProjectSummary, 'id' | 'code'>>(projects: readonly T[], value: string): T | undefined {
  return projects.find((p) => p.id === value) ?? projects.find((p) => sameProjectCode(p.code, value));
}

/** The project values of a query string: `project`, else an old link's `projectIds` (repeated or comma separated). */
export function namedProjects(params: URLSearchParams): string[] {
  const values = params.has(PROJECT_PARAM) ? [params.get(PROJECT_PARAM) ?? ''] : params.getAll(LEGACY_PROJECTS_PARAM);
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
 * What a link becomes: project codes turn into ids, an old link's `projectIds` becomes `project`, and projects the
 * caller cannot see leave the URL (with the month of the link, which belongs to the project it named). No other
 * project is opened instead: a page of one project then asks for one (ADR-0026). Null when the URL can stay as it is,
 * which is every choice made in the app.
 */
export function resolveLink(params: URLSearchParams, projects: readonly ProjectSummary[]): ResolvedLink | null {
  const named = namedProjects(params);
  const found = named.map((value) => projectNamed(projects, value));
  const legacy = params.has(LEGACY_PROJECTS_PARAM);
  if (!legacy && found.every((project, i) => project?.id === named[i])) return null;
  const shown = [...new Set(found.filter((project) => project !== undefined))];
  const missing = found.includes(undefined);
  const next = new URLSearchParams(params);
  if (missing) next.delete('month');
  next.delete(LEGACY_PROJECTS_PARAM);
  next.delete(PROJECT_PARAM);
  if (shown.length > 0) next.set(PROJECT_PARAM, shown.map((project) => project.id).join(','));
  return { params: next, missing, shown };
}
