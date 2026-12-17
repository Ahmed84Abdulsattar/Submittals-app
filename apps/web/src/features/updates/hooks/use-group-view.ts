import { useState } from 'react';

/** Which list of a tab is open, what is searched for in it and the page it is on. */
export interface GroupView<Id extends string> {
  /** Null until a person chooses: the first list is open. */
  id: Id | null;
  q: string;
  page: number;
}

const START = { id: null, q: '', page: 1 } as const;

/** Another project, log or period (`scope`) starts on the first list again. */
export function useGroupView<Id extends string>(scope: string) {
  const [at, setAt] = useState<{ scope: string; view: GroupView<Id> }>({ scope, view: START });
  const view: GroupView<Id> = at.scope === scope ? at.view : START;
  return { view, setView: (next: GroupView<Id>) => setAt({ scope, view: next }) };
}

/** Every answer holds the first page of every list, so only a search or a later page has to be asked for. */
export function askedOf<Id extends string>({ id, q, page }: GroupView<Id>): { group?: Id; q?: string; page?: number } {
  if (id === null || (q === '' && page === 1)) return {};
  return { group: id, page, ...(q === '' ? {} : { q }) };
}

export const firstPageOf = <Id extends string>(id: Id): GroupView<Id> => ({ id, q: '', page: 1 });

/** Search and paging of the list on screen. A view kept for a list that is gone does not count for the one shown instead. */
export function placeIn<Id extends string>(view: GroupView<Id>, shown: Id, onView: (next: GroupView<Id>) => void) {
  const { q, page } = view.id === shown ? view : firstPageOf(shown);
  return {
    q,
    page,
    onSearch: (next: string) => onView({ id: shown, q: next, page: 1 }),
    onPage: (next: number) => onView({ id: shown, q, page: next }),
  };
}
