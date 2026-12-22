import {
  LOG_TYPES,
  portfolioFiltersFromParams,
  submittalQueryToParams,
  type LogType,
  type PortfolioFilters,
} from '@innovo/contracts';
import { PROJECT_PARAM } from './project-choice-store';
import { readParams } from './read-params';

/**
 * The filters of the report screens (dashboards, subcontractors, register), kept in the URL so a filtered view can be
 * bookmarked and shared. The API applies them; this module only reads and writes the query string.
 * D40 (ADR-0015 B): the logs are always viewed one at a time, so `logType` is always one log, Shop Drawings by default
 * (left out of the URL). Location filters exist for the Shop Drawing template (SD, AB): Materials drops them (the API
 * would answer 400).
 */
export type ReportFilters = Omit<PortfolioFilters, 'sort'>;
export type ReportFilterKey = keyof ReportFilters;
/** A change to the filters; the log, when given, is one log. */
export type ReportFilterPatch = Partial<ReportFilters>;

/** The log shown when none is chosen (D40). */
export const DEFAULT_LOG_TYPE: LogType = 'SD';

/** The parameter old links named the project with; it is still read, and written as `project` (ADR-0026). */
export const LEGACY_PROJECTS_PARAM = 'projectIds';

/**
 * Query parameters this module owns; every other one (e.g. `page`) is left untouched. The project is read from
 * `project` (or an old link's `projectIds`) and written as `project`, only when the filters name one: the scope bar
 * chooses the project, so a filter change never takes it out of the URL.
 */
const OWNED_KEYS = [
  'projectIds',
  'logType',
  'discipline',
  'group',
  'category',
  'subcontractor',
  'location2',
  'from',
  'to',
] as const satisfies readonly ReportFilterKey[];

export const isLogType = (value: unknown): value is LogType => (LOG_TYPES as readonly unknown[]).includes(value);

/**
 * The log named in a query string, else Shop Drawings. Lenient on purpose: a bookmark from before D40 (`logType=SD,MS`)
 * opens its first log instead of failing the whole URL.
 */
export function logTypeFromParams(params: URLSearchParams): LogType {
  const values = params.getAll('logType').flatMap((value) => value.split(','));
  return values.find(isLogType) ?? DEFAULT_LOG_TYPE;
}

/** True when the view shows the Material log, which has no location columns. */
export function isMaterialOnly(filters: Pick<ReportFilters, 'logType'>): boolean {
  return filters.logType === 'MS';
}

function omit<T extends object, K extends keyof T>(value: T, ...keys: K[]): Omit<T, K> {
  return Object.fromEntries(Object.entries(value).filter(([name]) => !keys.includes(name as K))) as Omit<T, K>;
}

function withoutEmpty(filters: ReportFilters): ReportFilters {
  const entries = Object.entries(filters).filter(([, value]) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined && value !== '',
  );
  return { ...(Object.fromEntries(entries) as Partial<ReportFilters>), logType: filters.logType };
}

/** Normalised filters: empty values removed, location dropped for the Material log. */
export function normaliseFilters(filters: ReportFilters): ReportFilters {
  const clean = withoutEmpty(filters);
  return isMaterialOnly(clean) ? { ...omit(clean, 'location2'), logType: clean.logType } : clean;
}

/** Reads the filters from the query string; a value the contract rejects is ignored, the others still count. The log is always set. */
export function parseReportFilters(params: URLSearchParams): ReportFilters {
  const logType = logTypeFromParams(params);
  const own = new URLSearchParams();
  for (const key of OWNED_KEYS) {
    if (key === 'logType' || key === 'projectIds') continue;
    for (const value of params.getAll(key)) own.append(key, value);
  }
  const project = params.get(PROJECT_PARAM) || params.getAll(LEGACY_PROJECTS_PARAM).join(',');
  if (project) own.set('projectIds', project);
  own.set('logType', logType);
  // The contract refuses location filters with the Material log; drop them here so the rest of the URL still counts.
  if (logType === 'MS') own.delete('location2');
  const read = readParams(own, portfolioFiltersFromParams);
  return read === null ? { logType } : normaliseFilters(omit(read, 'sort'));
}

/** Writes the filters into `current`, leaving the parameters it does not own as they are (the default log is left out). */
export function buildReportParams(current: URLSearchParams, filters: ReportFilters): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const key of OWNED_KEYS) next.delete(key);
  submittalQueryToParams(normaliseFilters(filters)).forEach((value, key) => next.append(key, value));
  if (filters.logType === DEFAULT_LOG_TYPE) next.delete('logType');
  const projects = next.getAll(LEGACY_PROJECTS_PARAM).join(',');
  next.delete(LEGACY_PROJECTS_PARAM);
  if (projects) next.set(PROJECT_PARAM, projects);
  return next;
}

/** Number of filters that narrow the figures (not the project, which picks the scope, nor the log, which picks the view). */
export function activeFilterCount(filters: ReportFilters): number {
  return Object.keys(omit(withoutEmpty(filters), 'projectIds', 'logType')).length;
}

/** The filters a single-project endpoint accepts. */
export function projectFilters(filters: ReportFilters): Omit<ReportFilters, 'projectIds'> {
  return omit(filters, 'projectIds');
}

/**
 * The log to show for a project that has `available`: the current one when the project has it, else the project's first
 * log in the order Shop Drawings, Materials, As Built. A project with no log yet keeps the current one.
 */
export function logTypeFor(available: readonly LogType[], current: LogType): LogType {
  if (available.length === 0 || available.includes(current)) return current;
  return LOG_TYPES.find((t) => available.includes(t)) ?? current;
}
