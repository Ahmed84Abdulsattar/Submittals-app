import type { UpdatePeriod } from '@innovo/contracts';
import { SegmentedControl } from '@innovo/ui';
import { ControlRow } from '@/shared/filters';
import { updatesMessages as text } from '../messages';

interface UpdatesControlsProps {
  period: UpdatePeriod;
  /** "Latest file" belongs to one project. */
  periods: readonly UpdatePeriod[];
  onPeriod: (period: UpdatePeriod) => void;
}

/** How far back, in the control row every page shares; the project and the log are in the scope bar (ADR-0026). */
export function UpdatesControls({ period, periods, onPeriod }: UpdatesControlsProps) {
  return (
    <ControlRow label={text.controls}>
      <SegmentedControl
        label={text.period.label}
        showLabel
        fit="content"
        options={periods.map((p) => ({ value: p, label: text.period[p] }))}
        value={period}
        onValueChange={(value) => onPeriod(periods.find((p) => p === value) ?? period)}
      />
    </ControlRow>
  );
}
