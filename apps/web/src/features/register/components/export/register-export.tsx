'use client';

import type { Project, SubmittalListQuery } from '@innovo/contracts';
import { Button } from '@innovo/ui';
import { useState } from 'react';
import { logTypeLabel, useProjectOptions } from '@/shared/filters';
import { useRegisterExport } from '../../hooks/use-export';
import type { RegisterScope } from '../../hooks/use-register-scope';
import type { PeriodChoice } from '../../lib/export-period';
import { exportFilterTexts, hasDayFilter } from '../../lib/export-summary';
import { exportMessages as m } from '../../messages-export';
import type { ExportProject } from './export-dialog';
import { ExportDialog, preloadExportDialog } from './lazy-export-dialog';

export interface RegisterExportProps {
  scope: RegisterScope;
  query: SubmittalListQuery;
  /** The projects in view: their status lists name the Status filter in the summary. */
  projects: readonly Project[];
}

/** The project of the dialog: the one in view, or (All projects) a choice, preset when the view holds one project only. */
function useExportProject(scope: RegisterScope): ExportProject {
  const list = useProjectOptions(false);
  if (scope.projectId !== null) {
    const named = scope.project ?? scope.names.get(scope.projectId);
    return { kind: 'fixed', id: scope.projectId, label: named ? `${named.code} · ${named.name}` : '' };
  }
  const only = scope.projectIds.length === 1 ? (scope.projectIds[0] ?? null) : null;
  return { kind: 'choose', options: list.options, initial: only, isLoading: list.isLoading };
}

/**
 * "Export" at the end of the register's toolbar row (accessible name "Export to Excel"): opens the export dialog. Every
 * export is one project and the register's filters in view; the dialog adds the period.
 */
export function RegisterExport({ scope, query, projects }: RegisterExportProps) {
  const [open, setOpen] = useState(false);
  const exporter = useRegisterExport();
  const project = useExportProject(scope);
  const close = () => {
    setOpen(false);
    exporter.reset();
  };
  const run = (projectId: string, period: PeriodChoice) => {
    const projectCode = scope.names.get(projectId)?.code ?? scope.project?.code ?? projectId;
    exporter.mutate({ projectId, projectCode, query, period }, { onSuccess: close });
  };
  return (
    <>
      <Button
        variant="secondary"
        icon="download"
        onPointerEnter={() => void preloadExportDialog()}
        onFocus={() => void preloadExportDialog()} aria-label={m.button} className="whitespace-nowrap" onClick={() => setOpen(true)}>
        {m.short}
      </Button>
      {open && (
        <ExportDialog
          title={m.title}
          project={project}
          facts={[`${m.log}: ${logTypeLabel(query.logType)}`, ...(hasDayFilter(query) ? [m.dayFilterIgnored] : [])]}
          filters={exportFilterTexts(query, projects)}
          pending={exporter.isPending}
          error={exporter.error}
          onExport={run}
          onClose={close}
        />
      )}
    </>
  );
}
