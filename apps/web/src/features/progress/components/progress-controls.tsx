import { SegmentedControl, type SelectOption } from '@innovo/ui';
import { ProjectSelect, logTypeLabel } from '@/shared/filters';
import { LOG_TYPES, LogTypeSchema, type LogType } from '@innovo/contracts';
import { progressMessages as text } from '../messages';

const LOG_OPTIONS: readonly SelectOption[] = LOG_TYPES.map((t) => ({ value: t, label: logTypeLabel(t) }));

interface ProgressControlsProps {
  projectId: string | null;
  projectOptions: readonly SelectOption[];
  projectsLoading?: boolean;
  logType: LogType;
  /** Only the logs the project has data for are offered. */
  logTypes: readonly LogType[];
  onProject: (projectId: string) => void;
  onLogType: (logType: LogType) => void;
}

/**
 * Project and log, in the same one-row style as the shared filter bar (no bordered card): a month-end report is per
 * project and per log type (Shop Drawings, Materials and As Built are closed separately, D40), so the Log control has
 * no combined option.
 */
export function ProgressControls({
  projectId,
  projectOptions,
  projectsLoading = false,
  logType,
  logTypes,
  onProject,
  onLogType,
}: ProgressControlsProps) {
  return (
    <section
      aria-label={text.controls}
      className="flex flex-wrap items-end gap-3 [&>*]:max-sm:w-full"
    >
      <ProjectSelect
        options={projectOptions}
        value={projectId ?? ''}
        isLoading={projectsLoading}
        onChange={onProject}
      />
      {logTypes.length > 1 && (
        <SegmentedControl
          label={text.logType}
          options={LOG_OPTIONS.filter((o) => logTypes.some((t) => t === o.value))}
          value={logType}
          onValueChange={(value) => {
            const picked = LogTypeSchema.safeParse(value);
            if (picked.success) onLogType(picked.data);
          }}
        />
      )}
    </section>
  );
}
