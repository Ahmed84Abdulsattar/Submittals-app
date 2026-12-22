'use client';

import { Button } from '@innovo/ui';
import { useState } from 'react';
import type { ProjectOptions } from '@/shared/filters';
import { useCorrectionsExport } from '../../hooks/use-corrections';
import { TAB_STATUS, type CorrectionTab } from '../../hooks/use-corrections-view';
import type { PeriodChoice } from '../../lib/export-period';
import { exportMessages as m } from '../../messages-export';
import { registerMessages } from '../../messages';
import type { ExportProject } from './export-dialog';
import { ExportDialog, preloadExportDialog } from './lazy-export-dialog';

const text = registerMessages.corrections;

export interface CorrectionsExportProps {
  /** The project in view, or null for All projects. */
  projectId: string | null;
  tab: CorrectionTab;
  projects: ProjectOptions;
}

function exportProject(projectId: string | null, projects: ProjectOptions): ExportProject {
  const named = projects.projects.find((p) => p.id === projectId);
  if (projectId !== null) return { kind: 'fixed', id: projectId, label: named ? `${named.code} · ${named.name}` : '' };
  const only = projects.projects.length === 1 ? (projects.projects[0]?.id ?? null) : null;
  return { kind: 'choose', options: projects.options, initial: only, isLoading: projects.isLoading };
}

/** "Export to Excel" of the Corrections page: the list in view (its tab), of one project and the chosen period. */
export function CorrectionsExport({ projectId, tab, projects }: CorrectionsExportProps) {
  const [open, setOpen] = useState(false);
  const exporter = useCorrectionsExport();
  const close = () => {
    setOpen(false);
    exporter.reset();
  };
  const run = (id: string, period: PeriodChoice) => {
    const projectCode = projects.projects.find((p) => p.id === id)?.code ?? id;
    exporter.mutate({ projectId: id, projectCode, filters: { status: TAB_STATUS[tab] }, period }, { onSuccess: close });
  };
  return (
    <>
      <Button
        variant="secondary"
        icon="download"
        onPointerEnter={() => void preloadExportDialog()}
        onFocus={() => void preloadExportDialog()} onClick={() => setOpen(true)}>
        {text.export}
      </Button>
      {open && (
        <ExportDialog
          title={m.correctionsTitle}
          project={exportProject(projectId, projects)}
          filters={[`${m.list}: ${text.tabs[tab]}`]}
          pending={exporter.isPending}
          error={exporter.error}
          onExport={run}
          onClose={close}
        />
      )}
    </>
  );
}
