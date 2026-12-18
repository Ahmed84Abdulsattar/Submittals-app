import { type LogType, type UpdatePeriod } from '@innovo/contracts';
import { SegmentedControl } from '@innovo/ui';
import { ControlRow, filterMessages, type ProjectChoice } from '@/shared/filters';
import { updatesMessages as text } from '../messages';

interface UpdatesControlsProps {
  choice: ProjectChoice;
  /** A project id, or "" for every project. */
  onProject: (projectId: string) => void;
  logType: LogType;
  /** Only the logs the project has data for are offered. */
  logTypes: readonly LogType[];
  onLogType: (logType: LogType) => void;
  period: UpdatePeriod;
  /** "Latest file" belongs to one project. */
  periods: readonly UpdatePeriod[];
  onPeriod: (period: UpdatePeriod) => void;
}

/** Project, log and how far back, in the control row every page shares. */
export function UpdatesControls({ choice, onProject, logType, logTypes, onLogType, period, periods, onPeriod }: UpdatesControlsProps) {
  return (
    <ControlRow
      label={text.controls}
      project={{ options: choice.options, value: choice.projectId ?? '', isLoading: choice.isLoading, allLabel: filterMessages.allProjects, onChange: onProject }}
      log={{ value: logType, options: logTypes, onChange: onLogType }}
    >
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
