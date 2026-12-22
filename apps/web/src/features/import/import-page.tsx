'use client';

import { useEffect } from 'react';
import { Button, PageHeader } from '@innovo/ui';
import { NoAccessState } from '@/shared/feedback';
import { ReportBoundary } from '@/shared/project';
import { usePermissions } from '@/shared/session';
import { AttentionCard } from './components/attention-card';
import { GetStarted } from './components/get-started';
import { ImportDialog, preloadImportDialog } from './components/lazy-import-dialog';
import { RecentFilesCard } from './components/recent-files-card';
import { SharePointPanel } from './components/sharepoint-panel';
import { useImportProject } from './hooks/use-import-project';
import { useFilesFromSharePoint } from './hooks/use-sharepoint';
import { useUploadFlow } from './hooks/use-upload-flow';
import { hubMessages as h } from './hub-messages';
import { importMessages as m } from './messages';

/** `/import?upload=1` (the command palette's "Upload Excel") opens the upload dialog once, then drops the parameter. */
function useUploadFromUrl(canUpload: boolean, setOpen: (open: boolean) => void): void {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!canUpload || url.searchParams.get('upload') !== '1') return;
    url.searchParams.delete('upload');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    setOpen(true);
  }, [canUpload, setOpen]);
}

/**
 * The line under the title: what the Upload button is for. That files arrive from SharePoint is said only when they do.
 * The time zone is not repeated here (it is stated once for the whole app).
 */
function useSubtitle(canUpload: boolean, isAdmin: boolean): string | undefined {
  const fromSharePoint = useFilesFromSharePoint(canUpload && !isAdmin);
  if (!canUpload) return undefined;
  return fromSharePoint && !isAdmin ? h.byHand : h.note;
}

/**
 * The Import hub (D35): Upload Excel in the header, then its sections in a fixed order, each with its h2: Needs your
 * attention and Recent files (each its own height, D54), then SharePoint connection (one status row when sync is off).
 * Everything else (every file, a file's history, rows to review, projects) lives on its own page.
 */
export function ImportPage() {
  const { projectId, isLoading, error, retry } = useImportProject();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const flow = useUploadFlow(projectId);
  const canUpload = can('sync:run') || can('legacy:import');
  const isAdmin = can('sync:manage');
  useUploadFromUrl(canUpload, flow.setOpen);
  const loading = isLoading || permissionsLoading;
  const noProject = projectId === null && !loading && !error;

  const upload = canUpload && (
    <Button icon="import" onPointerEnter={() => void preloadImportDialog()} onFocus={() => void preloadImportDialog()} onClick={() => flow.setOpen(true)}>
      {m.dialog.open}
    </Button>
  );

  const subtitle = useSubtitle(canUpload, isAdmin);
  const noAccess = !permissionsLoading && !canUpload && !isAdmin;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={h.pageTitle} subtitle={subtitle} actions={upload || undefined} />
      <ReportBoundary isLoading={loading} error={error ?? null} onRetry={retry}>
        {noProject && (canUpload || can('projects:create')) && <GetStarted onUpload={() => flow.setOpen(true)} />}
        {isAdmin && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <AttentionCard />
            <RecentFilesCard />
          </div>
        )}
        {noAccess && <NoAccessState title={h.noAccess.title} description={h.noAccess.description} />}
        {can('users:manage') && <SharePointPanel projectId={projectId ?? null} />}
      </ReportBoundary>
      {flow.open && (
        <ImportDialog onClose={() => flow.setOpen(false)} onImported={flow.imported} onOpenProject={flow.openProject} />
      )}
    </div>
  );
}
