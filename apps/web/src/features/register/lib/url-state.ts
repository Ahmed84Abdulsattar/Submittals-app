import { DEFAULT_LOG_TYPE, logTypeFromParams } from '@/shared/filters';
import {
  DEFAULT_PAGE_SIZE,
  submittalQueryFromParams,
  submittalQueryToParams,
  type SubmittalListQuery,
} from '@innovo/contracts';

/** The register keeps its state in the URL, so a filtered view can be bookmarked, shared and survives a reload. */
const QUERY_KEYS = [
  'logType',
  'discipline',
  'group',
  'category',
  'subcontractor',
  'status',
  'revisionState',
  'location1',
  'location2',
  'location3',
  'from',
  'to',
  'overdue',
  'overdueMin',
  'overdueMax',
  'lateVsPlan',
  'rejectedTwice',
  'lookAhead',
  'includeRetired',
  'includeRemoved',
  'q',
  'sort',
  'page',
  'pageSize',
] as const;
const OPEN_KEY = 'open';

export interface RegisterUrlState {
  query: SubmittalListQuery;
  /** Id of the submittal open in the drawer. */
  openId: string | null;
}

/**
 * Reads the register state; params it does not own (e.g. `project`) are ignored, bad values fall back to defaults.
 * The register lists one log at a time (D40): `logType` always holds one log, Shop Drawings when the URL names none.
 */
export function parseRegisterParams(params: URLSearchParams): RegisterUrlState {
  const logType = logTypeFromParams(params);
  const own = new URLSearchParams();
  for (const key of QUERY_KEYS) {
    const value = params.get(key);
    if (value !== null && key !== 'logType') own.set(key, value);
  }
  own.set('logType', logType);
  // Location filters belong to the Shop Drawing template; with Materials the contract would refuse the whole URL.
  if (logType === 'MS') for (const key of ['location1', 'location2', 'location3']) own.delete(key);
  const parsed = submittalQueryFromParams(own);
  return { query: parsed.success ? parsed.data : { logType }, openId: params.get(OPEN_KEY) };
}

/** Query keys that narrow the register (everything but the log, which picks the view, sort and paging). */
const FILTER_KEYS = [
  'discipline', 'group', 'category', 'subcontractor', 'status', 'revisionState',
  'location1', 'location2', 'location3', 'from', 'to', 'overdue', 'overdueMin', 'overdueMax', 'lateVsPlan', 'rejectedTwice', 'lookAhead', 'includeRetired', 'includeRemoved', 'q',
] as const;

/** True when a search text or any filter narrows the register. */
export function hasActiveFilters(query: SubmittalListQuery): boolean {
  return FILTER_KEYS.some((key) => {
    const value = query[key];
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== '' && value !== false;
  });
}

/** Every filter cleared (used by "Clear filters"); the log stays. */
export const NO_FILTERS = Object.fromEntries(FILTER_KEYS.map((key) => [key, undefined])) as {
  [K in (typeof FILTER_KEYS)[number]]: undefined;
};

/** Page 1 and the default page size are left out of the URL to keep it short (Shop Drawings too, below). */
function compact(query: SubmittalListQuery): SubmittalListQuery {
  const { page, pageSize, ...rest } = query;
  return {
    ...rest,
    ...(page !== undefined && page > 1 ? { page } : {}),
    ...(pageSize !== undefined && pageSize !== DEFAULT_PAGE_SIZE ? { pageSize } : {}),
  };
}

/** Writes the register state into `current`, leaving params it does not own untouched. */
export function buildRegisterParams(current: URLSearchParams, state: RegisterUrlState): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const key of QUERY_KEYS) next.delete(key);
  submittalQueryToParams(compact(state.query)).forEach((value, key) => next.set(key, value));
  if (state.query.logType === DEFAULT_LOG_TYPE) next.delete('logType');
  if (state.openId) next.set(OPEN_KEY, state.openId);
  else next.delete(OPEN_KEY);
  return next;
}
