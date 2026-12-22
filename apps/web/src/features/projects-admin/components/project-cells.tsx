import type { LogType, ProjectAdminRow, ProjectLogFile } from '@innovo/contracts';
import { formatDateTime } from '@innovo/ui';
import { fileStatusNames, projectsMessages as m } from '../messages';

/** A project's settings page (the shared route; the name is kept for this feature's callers). */
export { projectSettingsHref as projectHref } from '@/shared/navigation';

/** The file in use for one log (name wraps), its status muted under it. */
export function LogFileCell({ file }: { file: ProjectLogFile | null }) {
  if (!file) return <span className="text-fg-muted">{m.noFile}</span>;
  return (
    <span className="block min-w-32">
      <span className="line-clamp-2 [overflow-wrap:anywhere]">
        {file.fileName}
      </span>
      <span className="block text-xs text-fg-muted">{fileStatusNames[file.status]}</span>
    </span>
  );
}

/** Latest submittals of the chosen log (D40: never one all-logs number). */
export const submittalsOf = (project: ProjectAdminRow, logType: LogType): number => project.submittals[logType];

export const lastImport = (project: ProjectAdminRow): string =>
  project.lastImportAt ? formatDateTime(project.lastImportAt) : m.never;
