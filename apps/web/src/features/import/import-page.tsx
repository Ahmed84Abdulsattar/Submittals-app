'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button, Card, ErrorState, PageHeader, Skeleton, formatTimeZone, linkClass } from '@innovo/ui';
import { isMockMode } from '@/shared/api';
import { useCurrentProject } from '@/shared/project';
import { usePermissions } from '@/shared/session';
import { AttentionCard } from './components/attention-card';
import { GetStarted } from './components/get-started';
import { ImportDialog } from './components/import-dialog';
import { RecentFilesCard } from './components/recent-files-card';
import { ResetDemo } from './components/reset-demo';
import { SharePointOffLine, SharePointPanel } from './components/sharepoint-panel';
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
 * The line under the title. A15: times in the cards carry no zone, so it names it once for admins, who see the timed
 * cards. Who only uploads reads what the button is for; that files arrive from SharePoint is said only when they do.
 */
function useSubtitle(canUpload: boolean, isAdmin: boolean): string | undefined {
  const fromSharePoint = useFilesFromSharePoint(canUpload && !isAdmin);
  if (isAdmin) return [canUpload && h.note, `${formatTimeZone()}.`].filter(Boolean).join(' ');
  if (!canUpload) return undefined;
  return fromSharePoint ? h.byHand : h.note;
}

/** The page opened by its address by somebody who can neither upload nor manage files: what it is for, and the way on. */
function NoAccess() {
  return (
    <Card title={h.noAccess.title} description={h.noAccess.description} lift={false}>
      <Link href="/" className={linkClass}>
        {h.noAccess.link}
      </Link>
    </Card>
  );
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

  const subtitle = useSubtitle(canUpload, isAdmin);
  const noAccess = !permissionsLoading && !canUpload && !isAdmin;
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
      {noAccess && <NoAccess />}
      {!permissionsLoading && can('users:manage') && <SharePointPanel projectId={projectId ?? null} />}
      {projectId && isMockMode() && <ResetDemo projectId={projectId} />}
      {flow.open && (
        <ImportDialog onClose={() => flow.setOpen(false)} onImported={flow.imported} onOpenProject={flow.openProject} />
      )}
    </div>
  );
}
