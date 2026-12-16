import type { LogType } from '@innovo/contracts';
import { ControlRow, type ProjectChoice } from '@/shared/filters';
import { packagesMessages as text } from '../messages';

interface PackagesControlsProps {
  choice: ProjectChoice;
  logType: LogType;
  /** Only the logs the project has are offered; one log is stated, not switched. */
  logTypes: readonly LogType[];
  onLogType: (logType: LogType) => void;
}

/** One project and one log at a time (D40), in the control row every page shares. */
export function PackagesControls({ choice, logType, logTypes, onLogType }: PackagesControlsProps) {
  return (
    <ControlRow
      label={text.controls}
      project={{ options: choice.options, value: choice.projectId ?? '', isLoading: choice.isLoading, onChange: choice.select }}
      log={{ value: logType, options: logTypes, onChange: onLogType }}
    />
  );
}
