import { describe, expect, it } from 'vitest';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { filterWaiting, inClosingOrder, monthsIn } from './waiting-months';

const of = (code: string, month: string, autoFreezeOn: string | null = null, name = `Project ${code}`): MonthAwaitingClose => ({
  project: { id: code, code, name },
  month,
  logTypes: ['SD'],
  autoFreezeOn,
});
const digest = (items: readonly MonthAwaitingClose[]) => items.map((i) => `${i.project.code} ${i.month}`);

describe('the months waiting to be closed', () => {
  it('puts the earliest closing day first, then the newest month, then the project code', () => {
    const items = [
      of('i99', '2026-07'),
      of('i128', '2026-08'),
      of('i100', '2026-09', '2026-10-06'),
      of('i99', '2026-09', '2026-10-06'),
      of('i120', '2026-08', '2026-09-06'),
      of('i101', '2026-07'),
    ];
    expect(digest(inClosingOrder(items))).toEqual(['i120 2026-08', 'i99 2026-09', 'i100 2026-09', 'i128 2026-08', 'i99 2026-07', 'i101 2026-07']);
  });

  it('counts the projects of each month, newest first', () => {
    expect(monthsIn([of('a', '2026-07'), of('a', '2026-09'), of('b', '2026-09')])).toEqual([
      { month: '2026-09', count: 2 },
      { month: '2026-07', count: 1 },
    ]);
  });

  it('finds a project by code or name, in any case and word order, within the chosen month', () => {
    const items = [of('i128', '2026-09', null, 'Marina Heights Tower'), of('i128', '2026-08', null, 'Marina Heights Tower'), of('i125', '2026-09', null, 'Palm Court')];
    expect(digest(filterWaiting(items, { q: 'I128', month: null }))).toEqual(['i128 2026-09', 'i128 2026-08']);
    expect(digest(filterWaiting(items, { q: ' tower marina ', month: '2026-09' }))).toEqual(['i128 2026-09']);
    expect(filterWaiting(items, { q: 'palm', month: '2026-08' })).toEqual([]);
    expect(filterWaiting(items, { q: '', month: null })).toHaveLength(3);
  });
});
