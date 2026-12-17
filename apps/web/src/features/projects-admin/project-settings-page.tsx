'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ErrorState, Icon, PageHeader, Skeleton, cx, formatTimeZone, linkClass } from '@innovo/ui';
import { usePermissions } from '@/shared/session';
import { DeleteSection } from './components/delete-section';
import { DetailsCard } from './components/details-card';
import { MembersCard } from './components/members-card';
import { PhotoCard } from './components/photo-card';
import { ProjectStatusChip } from './components/project-status-chip';
import { StatusActions } from './components/status-card';
import { useAdminProjects, useProject } from './hooks/use-projects-admin';
import { projectsMessages, settingsMessages as m } from './messages';
import { busyMessageOf } from '@/shared/api';

interface Props {
  projectCode: string;
  /** The project's Files table, titled inside its card (composed by the route: a feature never imports another feature). */
  files: (projectId: string, title: string) => ReactNode;
  /** The project's rows to review. */
  review: (projectId: string) => ReactNode;
  /** The upload button, given its label ("Upload a file for this project"). */
  upload: (label: string) => ReactNode;
}

/** `/projects/[code]/settings`: edit the project, change its status, see its files and rows to review (daily work), then what is set once: its photo and members. */
export function ProjectSettingsPage({ projectCode, files, review, upload }: Props) {
  const router = useRouter();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const list = useAdminProjects();
  const row = list.data?.items.find((p) => p.code === projectCode) ?? null;
  const project = useProject(row?.id ?? null);

  if (permissionsLoading || list.isPending || (row && project.isPending)) return <Skeleton className="h-64 w-full" />;
  if (!can('projects:approve')) return <p role="alert">{projectsMessages.noAccess}</p>;
  if (list.isError || project.isError) {
    return <ErrorState title={m.error.title} message={busyMessageOf(list.error ?? project.error)} onRetry={() => void (list.isError ? list : project).refetch()} />;
  }
  if (!row || !project.data) return <ErrorState title={m.notFound.title} message={m.notFound.description} />;
  const p = project.data;
  return (
    <div className="space-y-6">
      <Link href="/projects" className={cx(linkClass, 'self-start before:hidden')}>
        <Icon name="chevron-left" size={16} className="ui-nudge-start" />
        {m.back}
      </Link>
      <PageHeader
        title={p.name}
        subtitle={`${p.code} · ${formatTimeZone()}`}
        meta={<ProjectStatusChip status={p.status} />}
        actions={
          <>
            <StatusActions project={p} />
            {upload(m.upload)}
          </>
        }
      />
      <p className="-mt-3 text-sm text-fg-muted">{m.uploadHint}</p>
      <DetailsCard key={`${p.id}-${p.name}`} project={p} />
      {files(p.id, m.files.title)}
      {review(p.id)}
      <PhotoCard project={p} readOnly={!can('projects:image')} />
      <MembersCard key={p.memberIds.join(',')} project={p} readOnly={false} />
      {can('projects:delete') && <DeleteSection project={p} onDeleted={() => router.push('/projects')} />}
    </div>
  );
}
