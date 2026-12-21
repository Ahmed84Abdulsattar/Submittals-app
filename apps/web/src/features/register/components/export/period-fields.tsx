'use client';

import type { IsoMonth } from '@innovo/domain';
import { SegmentedControl, Select, formatMonth, type SelectOption } from '@innovo/ui';
import type { ExportPeriodState } from '../../hooks/use-export-period';
import { exportMessages as m } from '../../messages-export';

const KINDS = [
  { value: 'whole', label: m.periods.whole },
  { value: 'months', label: m.periods.months },
] as const;

const monthOptions = (months: readonly IsoMonth[]): SelectOption[] => months.map((month) => ({ value: month, label: formatMonth(month) }));

const isKind = (value: string): value is ExportPeriodState['kind'] => value === 'whole' || value === 'months';

/**
 * "Whole project" or "Months" (radios), then From and To for months: one month is the same month in both, To never
 * offers a month before From. The two pickers sit side by side from 640 px and stack on a phone.
 */
export function PeriodFields({ state }: { state: ExportPeriodState }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <SegmentedControl
        label={m.period}
        showLabel
        fullWidth
        options={KINDS}
        value={state.kind}
        onValueChange={(value) => isKind(value) && state.setKind(value)}
      />
      {state.kind === 'months' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={m.from} options={monthOptions(state.fromMonths)} value={state.from} onValueChange={state.setFrom} />
          <Select label={m.to} options={monthOptions(state.toMonths)} value={state.to} onValueChange={state.setTo} />
        </div>
      )}
    </div>
  );
}
