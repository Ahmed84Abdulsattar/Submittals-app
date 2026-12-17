import { useState } from 'react';
import type { MonthAwaitingClose } from '@innovo/contracts';
import { Input, Select } from '@innovo/ui';
import { formatMonth } from '@/shared/kpi';
import { monthEndMessages } from './messages';
import { filterWaiting, monthsIn, type MonthCount, type WaitingFilter } from './waiting-months';

const m = monthEndMessages.waiting;

/** A shorter list is read at a glance. */
const SEARCH_FROM = 8;

/** What is searched for, and what it leaves. A month that has nothing left (all closed) filters no more. */
export function useWaitingFilter(items: readonly MonthAwaitingClose[]) {
  const [asked, setFilter] = useState<WaitingFilter>({ q: '', month: null });
  const filter = { ...asked, month: items.some((i) => i.month === asked.month) ? asked.month : null };
  return { filter, setFilter, shown: filterWaiting(items, filter) };
}
export type WaitingFilterState = ReturnType<typeof useWaitingFilter>;

interface MonthChoiceProps {
  months: readonly MonthCount[];
  chosen: string | null;
  onChoose: (month: string | null) => void;
}

/** The months that wait, with how many projects each. */
function MonthChoice({ months, chosen, onChoose }: MonthChoiceProps) {
  return (
    <Select
      label={m.months}
      hideLabel
      placeholder={m.allMonths}
      options={months.map(({ month, count }) => ({ value: month, label: m.monthCount(formatMonth(month), count) }))}
      value={chosen ?? ''}
      onValueChange={(month) => onChoose(month === '' ? null : month)}
    />
  );
}

/** Search by project, and the month when more than one waits. */
export function WaitingTools({ items, state }: { items: readonly MonthAwaitingClose[]; state: WaitingFilterState }) {
  const { filter, setFilter } = state;
  const months = monthsIn(items);
  return (
    <>
      {items.length >= SEARCH_FROM && (
        <Input
          label={m.search}
          hideLabel
          type="search"
          icon="search"
          placeholder={m.searchPlaceholder}
          value={filter.q}
          onChange={(e) => setFilter({ ...filter, q: e.target.value })}
        />
      )}
      {months.length > 1 && <MonthChoice months={months} chosen={filter.month} onChoose={(month) => setFilter({ ...filter, month })} />}
    </>
  );
}
