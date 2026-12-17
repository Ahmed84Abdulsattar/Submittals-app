import type { LookAhead, PortfolioSubmittalQuery, Submittal } from '@innovo/contracts';
import { addDays } from '@innovo/domain';
import { PROJECT_PARAM, buildReportParams, projectFilters, type ReportFilters } from '@/shared/filters';
import type { TileTarget } from '@/shared/kpi';

/** The two lists: what we submit, and what the consultant returns. */
export type Step = 'submit' | 'back';
export type Weeks = 2 | 4;

const WINDOWS: Readonly<Record<Step, Readonly<Record<Weeks, LookAhead>>>> = {
  submit: { 2: 'SUBMIT_14', 4: 'SUBMIT_28' },
  back: { 2: 'RETURN_14', 4: 'RETURN_28' },
};

export const PAGE_SIZE = 25;

/** One page of a list, the nearest date first. The API decides which rows are ahead. */
export function stepQuery(step: Step, weeks: Weeks, filters: ReportFilters, page: number): PortfolioSubmittalQuery {
  return {
    ...filters,
    lookAhead: WINDOWS[step][weeks],
    sort: { field: step === 'submit' ? 'plannedSubmissionDate' : 'dueDate', direction: 'asc' },
    page,
    pageSize: PAGE_SIZE,
  };
}

export const dateOf = (step: Step, row: Submittal): string | null => (step === 'submit' ? row.plannedSubmissionDate : row.dueDate);

/** The Monday of the week a date falls in. */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, weekday === 0 ? -6 : 1 - weekday);
}

/** What to look at: a tile's rows, or the overdue rows of one age. */
export interface RegisterTarget extends TileTarget {
  overdueMin?: number;
  overdueMax?: number | null;
}

/** The register on one project or on all, with the page's filters and what to look at. */
export function registerHref(projectId: string | null, filters: ReportFilters, target: RegisterTarget, openId?: string): string {
  const start = new URLSearchParams(projectId === null ? {} : { [PROJECT_PARAM]: projectId });
  const params = buildReportParams(start, projectFilters(filters));
  if (target.overdue) params.set('overdue', 'true');
  if (target.lateVsPlan) params.set('lateVsPlan', 'true');
  if (target.overdueMin) params.set('overdueMin', String(target.overdueMin));
  if (target.overdueMax) params.set('overdueMax', String(target.overdueMax));
  if (openId !== undefined) params.set('open', openId);
  const qs = params.toString();
  return `/submittals${qs ? `?${qs}` : ''}`;
}

export const titleOf = (row: Submittal): string | null =>
  row.logType === 'MS' ? (row.materialDescription ?? row.materialItem) : (row.title ?? row.drawingTitle);
