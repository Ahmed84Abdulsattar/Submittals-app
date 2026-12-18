import type { Submittal } from '@innovo/contracts';
import { useState } from 'react';
import { useRowProjects, type RegisterScope } from '../hooks/use-register-scope';
import type { RegisterState } from '../hooks/use-register-state';
import { useDrawerTransition } from '../hooks/use-drawer-transition';
import { useRegisterRows } from '../hooks/use-submittals';
import { RegisterTable } from './register-table';
import { RegisterToolbar } from './register-toolbar';
import { SubmittalDrawer } from './submittal-drawer';

const NO_ROWS: readonly Submittal[] = [];

interface RegisterContentProps {
  scope: RegisterScope;
  state: RegisterState;
}

/**
 * The project of the open submittal: the chosen project, else (All projects) the project of its row on the page. A
 * revision opened from a row's ribbon is not on the page: the caller names its project (`remember`); one opened inside
 * the drawer belongs to the project already open. The last project is kept so the drawer can close with its animation.
 */
function useOpenProject(scope: RegisterScope, rows: readonly Submittal[], openId: string | null) {
  const onPage = rows.find((r) => r.id === openId)?.projectId ?? null;
  const [last, setLast] = useState<string | null>(null);
  if (onPage !== null && onPage !== last) setLast(onPage);
  const projectId = onPage ?? last;
  const projects = useRowProjects(scope, rows, projectId);
  const fromList = projectId === null ? undefined : projects.get(projectId);
  return { projects, project: scope.projectId === null ? fromList : (scope.project ?? undefined), remember: setLast };
}

/**
 * The register once its scope is known: toolbar, table and the read-only detail drawer. The table comes as it is: no
 * reveal-on-scroll wrapper, because a register far taller than the window can never be 20 % in view and stayed
 * invisible (an "empty" register until a reload); the shell's page entrance animates it.
 */
export function RegisterContent({ scope, state }: RegisterContentProps) {
  // The table's own query (cached): the drawer pages through these rows.
  const { data } = useRegisterRows(scope.projectId, state.query);
  const rows = data?.items ?? NO_ROWS;
  const { openRow, closeDrawer } = useDrawerTransition(state);
  const open = useOpenProject(scope, rows, state.openId);
  const openFrom = (id: string, projectId?: string) => {
    if (projectId !== undefined) open.remember(projectId);
    openRow(id);
  };
  return (
    <div className="flex flex-col gap-4">
      <RegisterTable
        scope={scope}
        projects={open.projects}
        state={state}
        onOpenRow={openFrom}
        toolbar={<RegisterToolbar query={state.query} scope={scope} projects={open.projects} onFilters={state.setFilters} onProject={state.selectProject} />}
      />
      {open.project && (
        <SubmittalDrawer
          project={open.project}
          submittalId={state.openId}
          rows={rows}
          onOpen={state.open}
          onClose={closeDrawer}
        />
      )}
    </div>
  );
}
