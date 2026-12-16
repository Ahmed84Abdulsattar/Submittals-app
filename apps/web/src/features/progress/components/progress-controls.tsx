import type { LogType } from '@innovo/contracts';
import { ControlRow, type ProjectOption } from '@/shared/filters';
import { progressMessages as text } from '../messages';

interface ProgressControlsProps {
  projectId: string | null;
  projectOptions: readonly ProjectOption[];
  projectsLoading?: boolean;
  logType: LogType;
  /** Only the logs the project has data for are offered. */
  logTypes: readonly LogType[];
  onProject: (projectId: string) => void;
  onLogType: (logType: LogType) => void;
}

/**
 * Project and log, in the control row every page shares: a month-end report is per project and per log type (Shop
 * Drawings, Materials and As Built are closed separately, D40), so the Log control has no combined option.
 */
export function ProgressControls(props: ProgressControlsProps) {
  const { projectId, projectOptions, projectsLoading = false, logType, logTypes, onProject, onLogType } = props;
  return (
    <ControlRow
      label={text.controls}
      project={{ options: projectOptions, value: projectId ?? '', isLoading: projectsLoading, onChange: onProject }}
      log={{ value: logType, options: logTypes, onChange: onLogType }}
    />
  );
}
