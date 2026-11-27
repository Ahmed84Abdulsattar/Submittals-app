import {
  LOG_TYPES,
  portfolioFiltersFromParams,
  submittalQueryToParams,
  type LogType,
  type PortfolioFilters,
} from '@innovo/contracts';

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

/** No filter, the default log. */
export const NO_REPORT_FILTERS: ReportFilters = { logType: DEFAULT_LOG_TYPE };

/** Query parameters this module owns; every other one (e.g. `project`) is left untouched. */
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

function isLogType(value: string): value is LogType {
  return (LOG_TYPES as readonly string[]).includes(value);
}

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

/** Reads the filters from the query string; values the contract rejects are ignored. The log is always set. */
export function parseReportFilters(params: URLSearchParams): ReportFilters {
  const logType = logTypeFromParams(params);
  const own = new URLSearchParams();
  for (const key of OWNED_KEYS) {
    if (key === 'logType') continue;
    for (const value of params.getAll(key)) own.append(key, value);
  }
  own.set('logType', logType);
  // The contract refuses location filters with the Material log; drop them here so the rest of the URL still counts.
  if (logType === 'MS') own.delete('location2');
  const parsed = portfolioFiltersFromParams(own);
  return parsed.success ? normaliseFilters(omit(parsed.data, 'sort')) : { logType };
}

/** Writes the filters into `current`, leaving the parameters it does not own as they are (the default log is left out). */
export function buildReportParams(current: URLSearchParams, filters: ReportFilters): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const key of OWNED_KEYS) next.delete(key);
  submittalQueryToParams(normaliseFilters(filters)).forEach((value, key) => next.append(key, value));
  if (filters.logType === DEFAULT_LOG_TYPE) next.delete('logType');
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
