import type { MonthAwaitingClose } from '@innovo/contracts';
import { isAutoFreezeLate } from '@innovo/domain';

/** The months waiting to be closed: their order, and what the search and the month buttons leave of them. */

export const isSame = (a: MonthAwaitingClose, projectId: string, month: string) =>
  a.project.id === projectId && a.month === month;

/** With the UTC date, which is never ahead of the server's business date: late is not shown too early. */
export const isLate = (autoFreezeOn: string): boolean => isAutoFreezeLate(autoFreezeOn, new Date().toISOString().slice(0, 10));

/** After every real day: a month without a closing day simply waits. */
const NO_DAY = '9999-12-31';

/** The earliest closing day first, so those past it lead; then the newest month, then the project code. */
export function inClosingOrder(items: readonly MonthAwaitingClose[]): MonthAwaitingClose[] {
  return [...items].sort(
    (a, b) =>
      (a.autoFreezeOn ?? NO_DAY).localeCompare(b.autoFreezeOn ?? NO_DAY) ||
      b.month.localeCompare(a.month) ||
      a.project.code.localeCompare(b.project.code, 'en', { numeric: true }),
  );
}

export interface MonthCount {
  month: string;
  count: number;
}

/** The months that wait, newest first, with how many projects each. */
export function monthsIn(items: readonly MonthAwaitingClose[]): MonthCount[] {
  const counts = new Map<string, number>();
  for (const { month } of items) counts.set(month, (counts.get(month) ?? 0) + 1);
  return [...counts].map(([month, count]) => ({ month, count })).sort((a, b) => b.month.localeCompare(a.month));
}

export interface WaitingFilter {
  q: string;
  /** Null: every month. */
  month: string | null;
}

/** Project code or name, every word of the search in any order. */
export function filterWaiting(items: readonly MonthAwaitingClose[], { q, month }: WaitingFilter): MonthAwaitingClose[] {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w !== '');
  return items.filter((item) => {
    const text = `${item.project.code} ${item.project.name}`.toLowerCase();
    return (month === null || item.month === month) && words.every((w) => text.includes(w));
  });
}
