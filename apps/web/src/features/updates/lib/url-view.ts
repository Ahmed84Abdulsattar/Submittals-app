import { DataCheckIdSchema, UpdateGroupIdSchema, type UpdateGroupId, type UpdatePeriod } from '@innovo/contracts';
import { LOOK_ALIKE, type FixKind } from './counts';
import { UPDATES_PERIOD_PARAM } from '@/shared/navigation';
import { FIRST_VIEW, type GroupView } from './group-view';

/**
 * The place on the page, in the URL: Back from a row returns to the same tab, list, search and page. The kind, search
 * and page are those of the open tab; what stands at its start is left out.
 */
export const PERIOD_PARAM = UPDATES_PERIOD_PARAM;
const TAB_PARAM = 'tab';

export type UpdatesTab = 'changed' | 'fix';
export type DaysPeriod = Exclude<UpdatePeriod, 'LATEST'>;

const DAYS: readonly DaysPeriod[] = ['WEEK', 'MONTH'];
const ALL: readonly UpdatePeriod[] = ['LATEST', ...DAYS];
const CHANGED: readonly UpdateGroupId[] = UpdateGroupIdSchema.options;
const FIX: readonly FixKind[] = [...DataCheckIdSchema.options, LOOK_ALIKE];

export interface Period {
  period: UpdatePeriod;
  /** The same for the list of every project, which has no latest file. */
  days: DaysPeriod;
  /** What can be chosen here. */
  periods: readonly UpdatePeriod[];
}

/** How far back. One project opens on its latest file. */
export function periodIn(params: URLSearchParams, oneProject: boolean): Period {
  const asked = params.get(PERIOD_PARAM);
  const days = DAYS.find((p) => p === asked) ?? 'WEEK';
  return { period: oneProject ? (ALL.find((p) => p === asked) ?? 'LATEST') : days, days, periods: oneProject ? ALL : DAYS };
}

export const tabIn = (params: URLSearchParams): UpdatesTab => (params.get(TAB_PARAM) === 'fix' ? 'fix' : 'changed');

function viewIn<Id extends string>(params: URLSearchParams, kinds: readonly Id[]): GroupView<Id> {
  const id = kinds.find((k) => k === params.get('kind')) ?? null;
  if (id === null) return FIRST_VIEW;
  const page = Number(params.get('page') ?? '1');
  return { id, q: params.get('q')?.trim() ?? '', page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
}

/** Where each tab stands: the open one as the URL says, the other one at its start. */
export function viewsIn(params: URLSearchParams): { changed: GroupView<UpdateGroupId>; fix: GroupView<FixKind> } {
  const tab = tabIn(params);
  return {
    changed: tab === 'changed' ? viewIn(params, CHANGED) : FIRST_VIEW,
    fix: tab === 'fix' ? viewIn(params, FIX) : FIRST_VIEW,
  };
}

/** The same URL with `changes`: an empty value takes the parameter out. */
export function withParams(params: URLSearchParams, changes: Readonly<Record<string, string>>): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value === '') next.delete(key);
    else next.set(key, value);
  }
  return next;
}

export const placeParams = ({ id, q, page }: GroupView<string>): Record<string, string> => ({
  kind: id ?? '',
  q,
  page: page > 1 ? String(page) : '',
});

export const tabParams = (tab: UpdatesTab): Record<string, string> => ({ [TAB_PARAM]: tab === 'changed' ? '' : tab });
