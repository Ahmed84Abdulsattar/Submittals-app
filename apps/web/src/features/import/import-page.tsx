'use client';

import { useEffect } from 'react';
import { Button, ErrorState, PageHeader, Skeleton, formatTimeZone } from '@innovo/ui';
import { isMockMode } from '@/shared/api';
import { useCurrentProject } from '@/shared/project';
import { usePermissions } from '@/shared/session';
import { AttentionCard } from './components/attention-card';
import { GetStarted } from './components/get-started';
import { ImportDialog } from './components/import-dialog';
import { RecentFilesCard } from './components/recent-files-card';
import { ResetDemo } from './components/reset-demo';
import { SharePointOffLine, SharePointPanel } from './components/sharepoint-panel';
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
 * The Import hub (D35): Upload Excel, then Needs your attention and Recent files (each its own height, D54), and the
 * SharePoint connection card (one caption line under the title when sync is off).
 * Everything else (every file, a file's history, rows to review, projects) lives on its own page.
 */
export function ImportPage() {
  const { projectId, isLoading, error, retry } = useCurrentProject();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const flow = useUploadFlow(projectId);
  const canUpload = can('sync:run') || can('legacy:import');
  const isAdmin = can('sync:manage');
  useUploadFromUrl(canUpload, flow.setOpen);
  const loading = isLoading || permissionsLoading;
  const noProject = projectId === null && !loading && !error;

  const upload = canUpload && (
    <Button icon="import" magnetic onClick={() => flow.setOpen(true)}>
      {m.dialog.open}
    </Button>
  );

  // A15: times in the cards carry no zone; the subtitle names it once (admins see the timed cards).
  const subtitle = [canUpload && h.note, isAdmin && `${formatTimeZone()}.`].filter(Boolean).join(' ') || undefined;
  return (
    <div className="space-y-6">
      <PageHeader title={h.pageTitle} subtitle={subtitle} actions={upload || undefined} />
      {!permissionsLoading && can('users:manage') && <SharePointOffLine />}
      {loading && <Skeleton className="h-48 w-full" />}
      {error && <ErrorState title={m.projectError.title} message={m.projectError.message} onRetry={retry} />}
      {noProject && (canUpload || can('projects:create')) && <GetStarted onUpload={() => flow.setOpen(true)} />}
      {!permissionsLoading && isAdmin && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <AttentionCard />
          <RecentFilesCard />
        </div>
      )}
      {!permissionsLoading && can('users:manage') && <SharePointPanel projectId={projectId ?? null} />}
      {projectId && isMockMode() && <ResetDemo projectId={projectId} />}
      {flow.open && (
        <ImportDialog onClose={() => flow.setOpen(false)} onImported={flow.imported} onOpenProject={flow.openProject} />
      )}
    </div>
  );
}
