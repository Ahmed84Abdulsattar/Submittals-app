import type { SubmittalFilters } from '@innovo/contracts';
import type { KpiFilter } from '@innovo/domain';
import { kpiFilterOf, type RegisterCriteria } from '../domain/register';
import type { SortSpec } from '../domain/sort';

/** Contract filters (query string) to the criteria of the domain predicate: ONE log type (D40), names differ. */
export function criteriaOf(filters: Omit<SubmittalFilters, 'sort'>): RegisterCriteria {
  return {
    logTypes: [filters.logType],
    disciplines: filters.discipline,
    groups: filters.group,
    categories: filters.category,
    subcontractors: filters.subcontractor,
    statuses: filters.status,
    revisionStates: filters.revisionState,
    location1: filters.location1,
    location2: filters.location2,
    location3: filters.location3,
    from: filters.from,
    to: filters.to,
    overdue: filters.overdue,
    overdueMin: filters.overdueMin,
    overdueMax: filters.overdueMax,
    rejectedTwice: filters.rejectedTwice,
    lateVsPlan: filters.lateVsPlan,
    lookAhead: filters.lookAhead,
    includeRetired: filters.includeRetired,
    includeRemoved: filters.includeRemoved,
    q: filters.q,
  };
}

/**
 * D5: the dimension filters of a request (register, KPIs, subcontractors) as the domain's KpiFilter. The one mapper:
 * the register and the figures filter the same rows.
 */
export const kpiFilterOfRequest = (filters: Omit<SubmittalFilters, 'sort'>): KpiFilter => kpiFilterOf(criteriaOf(filters));

export const sortOf = (filters: Pick<SubmittalFilters, 'sort'>): SortSpec | undefined =>
  filters.sort;
