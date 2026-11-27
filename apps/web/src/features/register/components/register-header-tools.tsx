import type { Project } from '@innovo/contracts';
import { Button, useToast, linkClass } from '@innovo/ui';
import { formatCount } from '@/shared/project';
import Link from 'next/link';
import { useRegisterAccess } from '../hooks/use-access';
import { useCorrectionConflicts } from '../hooks/use-corrections';
import { useExport, type ExportScope } from '../hooks/use-export';
import type { RegisterScope } from '../hooks/use-register-scope';
import type { RegisterState } from '../hooks/use-register-state';
import { useRegisterRows } from '../hooks/use-submittals';
import { registerMessages } from '../messages';

interface RegisterHeaderToolsProps {
  scope: RegisterScope;
  state: RegisterState;
}

/** Filtered row count as text (also a stable hook for e2e tests). Shares the table's query, so no extra request. */
function RegisterTotal({ projectId, query }: { projectId: string | null; query: RegisterState['query'] }) {
  const { data } = useRegisterRows(projectId, query);
  return (
    <p data-testid="register-total" className="text-sm text-fg-muted" aria-live="polite">
      {data ? registerMessages.submittalCount(formatCount(data.total), data.total) : ''}
    </p>
  );
}

/** Link to the conflict list; only the Technical Manager sees it. */
function ConflictsLink({ projectId }: { projectId: string }) {
  const access = useRegisterAccess();
  const allowed = access.has('submittal:correct');
  const { data } = useCorrectionConflicts(projectId, allowed, 1);
  if (!allowed) return null;
  return (
    <Link href="/submittals/corrections" className={linkClass}>
      {registerMessages.conflictsLink(data?.total ?? 0)}
    </Link>
  );
}

interface RegisterExportProps {
  /** The chosen project; null with All projects or while the chosen one loads. */
  project: Project | null;
  /** All projects: the export holds every visible project's log (one sheet, a Project column first). */
  allProjects: boolean;
  query: RegisterState['query'];
}

/**
 * "Export" (current filters) at the end of the toolbar row; its accessible name is the full "Export to Excel". With
 * All projects it exports every visible project's log; with a project, that project's log (disabled while it loads).
 */
export function RegisterExport({ project, allProjects, query }: RegisterExportProps) {
  const scope: ExportScope = allProjects
    ? { kind: 'all' }
    : { kind: 'project', projectId: project?.id ?? '', projectCode: project?.code ?? '' };
  const exporter = useExport(scope);
  const toast = useToast();
  const ready = allProjects || project !== null;
  const exportRegister = () =>
    exporter.mutate(query, {
      onError: () =>
        toast.show({
          tone: 'error',
          title: registerMessages.export.failedTitle,
          description: registerMessages.export.failedDescription,
        }),
    });
  return (
    <Button
      variant="secondary"
      icon="download"
      aria-label={registerMessages.export.button}
      disabled={!ready}
      title={allProjects ? registerMessages.export.allProjects : undefined}
      className="whitespace-nowrap"
      loading={exporter.isPending}
      onClick={exportRegister}
    >
      {registerMessages.export.short}
    </Button>
  );
}

/** Row count (the stable e2e hook) and, for the Technical Manager, the chosen project's conflicts link: the title row end. */
export function RegisterHeaderTools({ scope, state }: RegisterHeaderToolsProps) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:w-auto sm:justify-end">
      <RegisterTotal projectId={scope.projectId} query={state.query} />
      {scope.projectId !== null && <ConflictsLink projectId={scope.projectId} />}
    </div>
  );
}
