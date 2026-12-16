import { UpdatePeriodSchema, type LogType, type UpdatePeriod } from '@innovo/contracts';
import { SegmentedControl } from '@innovo/ui';
import { ControlRow, type ProjectChoice } from '@/shared/filters';
import { updatesMessages as text } from '../messages';

interface UpdatesControlsProps {
  choice: ProjectChoice;
  logType: LogType;
  /** Only the logs the project has data for are offered. */
  logTypes: readonly LogType[];
  onLogType: (logType: LogType) => void;
  period: UpdatePeriod;
  onPeriod: (period: UpdatePeriod) => void;
}

/** Project, log and how far back, in the control row every page shares. */
export function UpdatesControls({ choice, logType, logTypes, onLogType, period, onPeriod }: UpdatesControlsProps) {
  return (
    <ControlRow
      label={text.controls}
      project={{ options: choice.options, value: choice.projectId ?? '', isLoading: choice.isLoading, onChange: choice.select }}
      log={{ value: logType, options: logTypes, onChange: onLogType }}
    >
      <SegmentedControl
        label={text.period.label}
        showLabel
        fit="content"
        options={UpdatePeriodSchema.options.map((p) => ({ value: p, label: text.period[p] }))}
        value={period}
        onValueChange={(value) => onPeriod(UpdatePeriodSchema.catch(period).parse(value))}
      />
    </ControlRow>
  );
}
