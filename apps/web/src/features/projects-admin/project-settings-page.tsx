'use client';

import type { ReactNode } from 'react';
import type { Project } from '@innovo/contracts';
import { ErrorState, PageHeader, Tabs } from '@innovo/ui';
import { NoAccessState } from '@/shared/feedback';
import { usePermissions } from '@/shared/session';
import { DeleteSection } from './components/delete-section';
import { DetailsCard } from './components/details-card';
import { MembersCard } from './components/members-card';
import { PhotoCard } from './components/photo-card';
import { ProjectStatusChip } from './components/project-status-chip';
import { StatusActions } from './components/status-card';
import { useAdminProjects, useProject } from './hooks/use-projects-admin';
import { projectsMessages, settingsMessages as m } from './messages';
import { ReportBoundary } from '@/shared/project';
import { TrailLink, hereCrumb, navCrumb, useNavigate } from '@/shared/layout';

interface Props {
  projectCode: string;
  /** The project's Files table, titled inside its card (composed by the route: a feature never imports another feature). */
  files: (projectId: string, title: string) => ReactNode;
  /** The project's rows to review. */
  review: (projectId: string) => ReactNode;
  /** The upload button, given its label ("Upload a file for this project"). */
  upload: (label: string) => ReactNode;
}

interface WaitingProps {
  denied: boolean;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
}

/** The page before its project is shown (no access, loading, error, unknown code): still a page with its h1. */
function SettingsWaiting({ denied, loading, error, onRetry }: WaitingProps) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={projectsMessages.title} />
      {denied ? (
        <NoAccessState title={projectsMessages.noAccess.title} description={projectsMessages.noAccess.description} />
      ) : (
        <ReportBoundary isLoading={loading} error={error} onRetry={onRetry}>
          <ErrorState title={m.notFound.title} message={m.notFound.description} />
        </ReportBoundary>
      )}
    </div>
  );
}

interface TabsProps extends Omit<Props, 'projectCode'> {
  project: Project;
  canDelete: boolean;
  canEditPhoto: boolean;
  onDeleted: () => void;
}

/** One tab per part of the project: Details (with the danger zone at its end), Files, Rows to review, Photo, Members. */
function SettingsTabs({ project: p, files, review, canDelete, canEditPhoto, onDeleted }: TabsProps) {
  const t = m.tabs;
  return (
    <Tabs
      label={t.label}
      items={[
        {
          id: 'details',
          label: t.details,
          panel: (
            <div className="flex flex-col gap-4">
              <DetailsCard key={`${p.id}-${p.name}`} project={p} />
              {canDelete && <DeleteSection project={p} onDeleted={onDeleted} />}
            </div>
          ),
        },
        {
          id: 'files',
          label: t.files,
          panel: (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-fg-muted">{m.uploadHint}</p>
              {files(p.id, m.files.title)}
            </div>
          ),
        },
        { id: 'review', label: t.review, panel: review(p.id) },
        { id: 'photo', label: t.photo, panel: <PhotoCard project={p} readOnly={!canEditPhoto} /> },
        { id: 'members', label: t.members, panel: <MembersCard key={p.memberIds.join(',')} project={p} readOnly={false} /> },
      ]}
    />
  );
}

/** `/projects/[code]/settings`: edit the project and change its status; its files, rows to review, photo and members in tabs. */
export function ProjectSettingsPage({ projectCode, files, review, upload }: Props) {
  const navigate = useNavigate();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const list = useAdminProjects();
  const row = list.data?.items.find((p) => p.code === projectCode) ?? null;
  const project = useProject(row?.id ?? null);

  const loading = permissionsLoading || list.isPending || (row !== null && project.isPending);
  const denied = !loading && !can('projects:approve');
  const p = project.data;
  if (denied || loading || list.isError || project.isError || !row || !p) {
    const retry = () => void (list.isError ? list : project).refetch();
    return <SettingsWaiting denied={denied} loading={loading} error={list.error ?? project.error} onRetry={retry} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumbs={[navCrumb('/projects'), hereCrumb(p.name)]}
        linkComponent={TrailLink}
        title={p.name}
        subtitle={p.code}
        meta={<ProjectStatusChip status={p.status} />}
        actions={
          <>
            <StatusActions project={p} />
            {upload(m.upload)}
          </>
        }
      />
      <SettingsTabs
        {...{ project: p, files, review, upload }}
        canDelete={can('projects:delete')}
        canEditPhoto={can('projects:image')}
        onDeleted={() => void navigate('/projects')}
      />
    </div>
  );
}
