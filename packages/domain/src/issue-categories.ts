import type { IssueStatus } from './issue-status';
import { listKey } from './rules/list-key';

/** How many issues have this category text and this status (the store groups them; free text, so spellings differ). */
export interface IssueCategoryCount {
  readonly category: string | null;
  readonly status: IssueStatus;
  readonly count: number;
}

/** The issues of one category. `open` counts OPEN and REOPENED (both still need work), `closed` counts CLOSED. */
export interface IssueCategoryGroup {
  /** The most frequent spelling; null = the issues without a category. */
  readonly category: string | null;
  readonly open: number;
  readonly closed: number;
  readonly total: number;
}

interface Bucket {
  open: number;
  closed: number;
  readonly spellings: Map<string, number>;
}

function bucketsOf(counts: readonly IssueCategoryCount[]): Map<string, Bucket> {
  const buckets = new Map<string, Bucket>();
  for (const { category, status, count } of counts) {
    const spelling = category?.trim() ?? '';
    const key = listKey(spelling);
    const bucket = buckets.get(key) ?? { open: 0, closed: 0, spellings: new Map<string, number>() };
    bucket[status === 'CLOSED' ? 'closed' : 'open'] += count;
    bucket.spellings.set(spelling, (bucket.spellings.get(spelling) ?? 0) + count);
    buckets.set(key, bucket);
  }
  return buckets;
}

/** Most frequent spelling; ties go by the alphabet, so the answer never depends on the order of the store. */
function spellingOf(bucket: Bucket): string {
  const ranked = [...bucket.spellings].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return ranked[0]?.[0] ?? '';
}

/**
 * Issues per impact category (ADR-0023): the same category written with other capitals or spaces is one group. Largest
 * first, then by name; the issues without a category are a group of their own, last, so nothing is left out.
 */
export function groupIssuesByCategory(counts: readonly IssueCategoryCount[]): IssueCategoryGroup[] {
  return [...bucketsOf(counts)]
    .map(([key, b]) => ({
      category: key === '' ? null : spellingOf(b),
      open: b.open,
      closed: b.closed,
      total: b.open + b.closed,
    }))
    .sort(
      (a, b) =>
        Number(a.category === null) - Number(b.category === null) ||
        b.total - a.total ||
        (a.category ?? '').localeCompare(b.category ?? ''),
    );
}
