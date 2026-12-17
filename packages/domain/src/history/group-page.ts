/** Rows of one group per page, unless the caller asks for another number. */
export const UPDATE_PAGE_SIZE = 25;

/** What the lists of the Updates page can be searched by. */
export interface SearchableItem {
  readonly submittalRef: string;
  readonly title: string | null;
  readonly subcontractor: string | null;
}

export interface GroupPageQuery<Id> {
  /** The group `q` and `page` are for; every other group answers with its first page. Left out: they are for every group. */
  readonly group?: Id;
  readonly q?: string;
  /** 1-based. */
  readonly page?: number;
  readonly pageSize?: number;
}

export interface GroupPage<Id, Item> {
  readonly id: Id;
  /** Every row of the group, whatever is searched for. */
  readonly count: number;
  /** The rows that match the search: what can be paged through. The same as `count` without one. */
  readonly found: number;
  /** One page of the rows found; empty past the last page. */
  readonly items: Item[];
}

/** Text in the reference, the title or the subcontractor, in any case. */
function matches(item: SearchableItem, needle: string): boolean {
  return [item.submittalRef, item.title, item.subcontractor].some((text) => text?.toLowerCase().includes(needle) === true);
}

/**
 * The groups of the Updates page with one page of rows each (docs/05 section 18). The counts are always complete, so the
 * numbers on the tab, on each group and in the paging are the same.
 */
export function pageGroups<Id, Item extends SearchableItem>(
  groups: readonly { readonly id: Id; readonly items: readonly Item[] }[],
  query: GroupPageQuery<Id>,
): GroupPage<Id, Item>[] {
  const { page = 1, pageSize = UPDATE_PAGE_SIZE } = query;
  const needle = query.q?.trim().toLowerCase() ?? '';
  return groups.map(({ id, items }) => {
    const asked = query.group === undefined || query.group === id;
    const found = asked && needle !== '' ? items.filter((item) => matches(item, needle)) : items;
    const start = asked ? (page - 1) * pageSize : 0;
    return { id, count: items.length, found: found.length, items: found.slice(start, start + pageSize) };
  });
}
