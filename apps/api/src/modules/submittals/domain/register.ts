import {
  isAhead,
  matchesFilter,
  type KpiFilter,
  type LogType,
  type LookAhead,
  type RevisionState,
} from '@innovo/domain';
import type { RowView } from './row-model';

/**
 * What the register, its export and (later) the KPIs filter by (contracts `SubmittalFilters`, docs/05 section 6).
 * Several values of one filter are OR, filters are AND. Values are compared trimmed and case-insensitively by
 * `matchesFilter` of @innovo/domain, the single place the filter rules live.
 */
export interface RegisterCriteria {
  readonly logTypes?: readonly LogType[] | undefined;
  readonly disciplines?: readonly string[] | undefined;
  readonly groups?: readonly string[] | undefined;
  readonly categories?: readonly string[] | undefined;
  readonly subcontractors?: readonly string[] | undefined;
  readonly statuses?: readonly string[] | undefined;
  readonly revisionStates?: readonly RevisionState[] | undefined;
  readonly location1?: readonly string[] | undefined;
  readonly location2?: readonly string[] | undefined;
  readonly location3?: readonly string[] | undefined;
  /** Inclusive range on Date Submitted, or Planned Submission Date for rows not submitted (D5). */
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  /** Only rows whose Overdue Days is above zero. */
  readonly overdue?: boolean | undefined;
  /** Only rows not submitted yet although their planned date has passed. */
  readonly lateVsPlan?: boolean | undefined;
  /** Only rows whose next step (submission or return) falls in the window. */
  readonly lookAhead?: LookAhead | undefined;
  readonly includeRetired?: boolean | undefined;
  readonly includeRemoved?: boolean | undefined;
  /** Case-insensitive substring of Ref. No., title or description. */
  readonly q?: string | undefined;
}

const present = <T>(list: readonly T[] | undefined): list is readonly T[] =>
  list !== undefined && list.length > 0;

/** The dimension filters the register shares with the KPIs. */
export function kpiFilterOf(criteria: RegisterCriteria): KpiFilter {
  const range = criteria.from !== undefined || criteria.to !== undefined;
  return {
    ...(criteria.logTypes === undefined ? {} : { logTypes: criteria.logTypes }),
    ...(criteria.disciplines === undefined ? {} : { disciplines: criteria.disciplines }),
    ...(criteria.groups === undefined ? {} : { groups: criteria.groups }),
    ...(criteria.categories === undefined ? {} : { categories: criteria.categories }),
    ...(criteria.subcontractors === undefined ? {} : { subcontractors: criteria.subcontractors }),
    ...(criteria.location1 === undefined ? {} : { location1: criteria.location1 }),
    ...(criteria.location2 === undefined ? {} : { location2: criteria.location2 }),
    ...(criteria.location3 === undefined ? {} : { location3: criteria.location3 }),
    ...(range ? { dateRange: { from: criteria.from ?? null, to: criteria.to ?? null } } : {}),
  };
}

function matchesText(view: RowView, needle: string): boolean {
  const row = view.effective.row;
  return [
    row.submittalRef,
    row.title,
    row.drawingTitle,
    row.drawingNo,
    row.materialItem,
    row.materialDescription,
  ].some((value) => value?.toLowerCase().includes(needle) === true);
}

/**
 * Register predicate: the dimension filters plus status, revision state (default L), overdue, late vs plan, text, retired and removed.
 * Rows removed from the file and retired legacy rows are hidden unless asked for.
 */
export function registerPredicate(criteria: RegisterCriteria): (view: RowView) => boolean {
  const kpiFilter = kpiFilterOf(criteria);
  const states: readonly RevisionState[] = present(criteria.revisionStates)
    ? criteria.revisionStates
    : ['L'];
  const needle = criteria.q?.trim().toLowerCase();
  return (view) => {
    const { stored, ev } = view;
    if (stored.removedAt !== null && criteria.includeRemoved !== true) return false;
    if (stored.data.retired && criteria.includeRetired !== true) return false;
    return (
      matchesFilter(ev, kpiFilter) &&
      states.includes(ev.revisionState) &&
      (!present(criteria.statuses) ||
        (ev.status !== null && criteria.statuses.includes(ev.status))) &&
      (criteria.overdue !== true || ev.overdueDays > 0) &&
      (criteria.lateVsPlan !== true || ev.lateVsPlan) &&
      (criteria.lookAhead === undefined || isAhead(ev.nextStep, criteria.lookAhead)) &&
      (!needle || matchesText(view, needle))
    );
  };
}
