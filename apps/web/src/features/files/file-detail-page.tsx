'use client';

import type { FileDetail } from '@innovo/contracts';
import { Breadcrumbs, ErrorState, LifecycleTrack, Skeleton, TitleBlock, formatDateTime, type TitleBlockCell } from '@innovo/ui';
import { ApiError, busyMessageOf } from '@/shared/api';
import { NoAccessState } from '@/shared/feedback';
import { ReportBoundary } from '@/shared/project';
import { usePermissions } from '@/shared/session';
import { ExcelCheckSection } from './components/excel-check-section';
import { FileHeaderActions } from './components/file-header-actions';
import { FileStatusChip } from './components/file-status-chip';
import { FileNotesSection, FileSummarySection } from './components/file-summary-card';
import { ImportHistory } from './components/import-history';
import { RefusedCard } from './components/refused-card';
import { ReviewRows } from './components/review-rows';
import { WaitingCard } from './components/waiting-card';
import { useFile } from './hooks/use-files';
import { lifecycleOf } from './lib/lifecycle';
import { detailMessages as m, filesMessages, lifecycleMessages } from './messages';
import { TrailLink, hereCrumb, navCrumb, useNavigate } from '@/shared/layout';

const cellsOf = (f: FileDetail): TitleBlockCell[] => [
  { label: m.summary.status, value: <FileStatusChip status={f.status} /> },
  { label: m.summary.project, value: `${f.project.code} ${f.project.name}` },
  { label: m.summary.log, value: filesMessages.logs[f.logType] },
  { label: m.summary.format, value: filesMessages.formats[f.format] },
  { label: m.summary.uploadedBy, value: f.uploadedBy?.name ?? filesMessages.sharePointUser },
  { label: m.summary.uploadedAt, value: formatDateTime(f.uploadedAt) },
  { label: m.summary.excelSaved, value: formatDateTime(f.lastModifiedAt) },
];

/** The file's life on one line (ui LifecycleTrack), the current node lit; times formatted here. */
function FileLifecycle({ file }: { file: FileDetail }) {
  const nodes = lifecycleOf(file);
  const current = nodes.find((n) => n.state === 'current')?.id ?? nodes[0]?.id ?? '';
  const track = nodes.map((n) => ({ id: n.id, label: n.label, ...(n.at ? { time: formatDateTime(n.at) } : {}) }));
  return <LifecycleTrack nodes={track} current={current} label={lifecycleMessages.track} />;
}

/** Title block (v4 §14.3): the file name as the H1 (28 / 600), its cells, the actions at the end; the track under it. */
function FileHeader({ file, onDeleted }: { file: FileDetail; onDeleted: () => void }) {
  return (
    <div className="space-y-4">
      <section aria-label={m.titleBlock}>
        <TitleBlock
          title={file.fileName}
          overline={m.overline}
          cells={cellsOf(file)}
          actions={<FileHeaderActions file={file} onDeleted={onDeleted} />}
        />
      </section>
      <div className="px-1 pt-2">
        <FileLifecycle file={file} />
      </div>
    </div>
  );
}

/** What it did, notes and history: one surface with hairline-divided sections (v4 §14.2), not cards in cards. */
function FileSurface({ file }: { file: FileDetail }) {
  return (
    <div className="glass-card space-y-6 divide-y divide-hair rounded-card p-6 [&>*:not(:first-child)]:pt-6">
      <FileSummarySection file={file} />
      <ExcelCheckSection file={file} />
      <FileNotesSection file={file} />
      <ImportHistory history={file.history} />
    </div>
  );
}

/** The page's shape while the file loads (title block, lifecycle, two cards), so nothing jumps when it arrives. */
function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-48 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

/** One file: its title block and lifecycle, what it did, its rows to review, its history and the admin actions. */
export function FileDetailPage({ fileId }: { fileId: string }) {
  const navigate = useNavigate();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const file = useFile(fileId);

  if (permissionsLoading || file.isPending || !can('sync:manage')) {
    return (
      <ReportBoundary isLoading={permissionsLoading || (can('sync:manage') && file.isPending)} error={null} onRetry={() => undefined} skeleton={<DetailSkeleton />}>
        <NoAccessState title={filesMessages.noAccess.title} description={filesMessages.noAccess.description} />
      </ReportBoundary>
    );
  }
  if (file.isError) {
    const gone = file.error instanceof ApiError && file.error.status === 404;
    return gone ? (
      <ErrorState title={m.notFound.title} message={m.notFound.description} />
    ) : (
      <ErrorState title={m.error.title} message={busyMessageOf(file.error)} onRetry={() => void file.refetch()} />
    );
  }
  const f = file.data;
  return (
    <div className="flex flex-col gap-4">
      {/* The trail sits on the title, as on every child page's header. */}
      <div>
        <Breadcrumbs
          items={[navCrumb('/import'), navCrumb('/import/files'), hereCrumb(f.fileName)]}
          linkComponent={TrailLink}
        />
        <FileHeader file={f} onDeleted={() => void navigate('/import/files')} />
      </div>
      {f.status === 'WAITING' && <WaitingCard file={f} />}
      {f.status === 'REFUSED' && <RefusedCard file={f} />}
      <FileSurface file={f} />
      <ReviewRows fileId={f.id} />
    </div>
  );
}
