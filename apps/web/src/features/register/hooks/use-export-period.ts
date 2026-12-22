'use client';

import type { IsoMonth } from '@innovo/domain';
import { useMemo, useState } from 'react';
import { useToday } from '@/shared/session';
import {
  WHOLE_PROJECT,
  exportMonths,
  monthsFromOn,
  thisMonthPeriod,
  withFrom,
  withTo,
  type PeriodChoice,
  type MonthsChoice,
} from '../lib/export-period';

export interface ExportPeriodState {
  /** What the export sends. */
  period: PeriodChoice;
  kind: PeriodChoice['kind'];
  setKind: (kind: PeriodChoice['kind']) => void;
  /** The chosen months, kept while "Whole project" is on so switching back restores them. */
  from: IsoMonth;
  to: IsoMonth;
  setFrom: (month: IsoMonth) => void;
  setTo: (month: IsoMonth) => void;
  /** Newest first: every month From offers, and the ones To offers (From and later). */
  fromMonths: readonly IsoMonth[];
  toMonths: readonly IsoMonth[];
}

/**
 * The period of the export dialog: "Whole project" (the default) or From–To months, both the current month at first.
 * `first` is the project's first month when known; otherwise the pickers go back 36 months.
 */
export function useExportPeriod(first?: IsoMonth | null): ExportPeriodState {
  const today = useToday();
  const [kind, setKind] = useState<PeriodChoice['kind']>('whole');
  const [months, setMonths] = useState<MonthsChoice>(() => thisMonthPeriod(today));
  const fromMonths = useMemo(() => exportMonths(today, first), [today, first]);
  const toMonths = useMemo(() => monthsFromOn(fromMonths, months.from), [fromMonths, months.from]);
  return {
    period: kind === 'whole' ? WHOLE_PROJECT : months,
    kind,
    setKind,
    from: months.from,
    to: months.to,
    setFrom: (month) => setMonths((m) => withFrom(m, month)),
    setTo: (month) => setMonths((m) => withTo(m, month)),
    fromMonths,
    toMonths,
  };
}
