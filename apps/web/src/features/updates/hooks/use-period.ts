'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import type { UpdatePeriod } from '@innovo/contracts';
import { hrefOf, replaceUrl } from '@/shared/navigation';

export const PERIOD_PARAM = 'period';
export type DaysPeriod = Exclude<UpdatePeriod, 'LATEST'>;

const DAYS: readonly DaysPeriod[] = ['WEEK', 'MONTH'];
const ALL: readonly UpdatePeriod[] = ['LATEST', ...DAYS];

interface Period {
  period: UpdatePeriod;
  /** The same for the list of every project, which has no latest file. */
  days: DaysPeriod;
  /** What can be chosen here. */
  periods: readonly UpdatePeriod[];
  setPeriod: (period: UpdatePeriod) => void;
}

/** How far back, in the URL so that a project opened from the list keeps it. One project opens on its latest file. */
export function usePeriod(oneProject: boolean): Period {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const asked = new URLSearchParams(search).get(PERIOD_PARAM);
  const days = DAYS.find((p) => p === asked) ?? 'WEEK';
  const setPeriod = (next: UpdatePeriod) => {
    const params = new URLSearchParams(search);
    params.set(PERIOD_PARAM, next);
    replaceUrl(hrefOf(pathname, params));
  };
  return { period: oneProject ? (ALL.find((p) => p === asked) ?? 'LATEST') : days, days, periods: oneProject ? ALL : DAYS, setPeriod };
}
