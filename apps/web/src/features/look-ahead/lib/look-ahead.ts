import type { LookAhead, PortfolioSubmittalQuery, Submittal } from '@innovo/contracts';
import { addDays } from '@innovo/domain';
import type { ReportFilters } from '@/shared/filters';
import { LIST_PAGE_SIZE } from '@/shared/lists';

/** The two lists: what we submit, and what the consultant returns. */
export type Step = 'submit' | 'back';
export type Weeks = 2 | 4;

const WINDOWS: Readonly<Record<Step, Readonly<Record<Weeks, LookAhead>>>> = {
  submit: { 2: 'SUBMIT_14', 4: 'SUBMIT_28' },
  back: { 2: 'RETURN_14', 4: 'RETURN_28' },
};

/** One page of a list, the nearest date first. The API decides which rows are ahead. */
export function stepQuery(step: Step, weeks: Weeks, filters: ReportFilters, page: number): PortfolioSubmittalQuery {
  return {
    ...filters,
    lookAhead: WINDOWS[step][weeks],
    sort: { field: step === 'submit' ? 'plannedSubmissionDate' : 'dueDate', direction: 'asc' },
    page,
    pageSize: LIST_PAGE_SIZE,
  };
}

export const dateOf = (step: Step, row: Submittal): string | null => (step === 'submit' ? row.plannedSubmissionDate : row.dueDate);

/** The Monday of the week a date falls in. */
export function weekStart(date: string): string {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, weekday === 0 ? -6 : 1 - weekday);
}

export const titleOf = (row: Submittal): string | null =>
  row.logType === 'MS' ? (row.materialDescription ?? row.materialItem) : (row.title ?? row.drawingTitle);
