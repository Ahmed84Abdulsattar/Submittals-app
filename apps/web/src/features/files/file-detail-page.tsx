'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { FileDetail } from '@innovo/contracts';
import { ErrorState, Icon, LifecycleTrack, Skeleton, TitleBlock, cx, formatDateTime, formatTimeZone, linkClass, type TitleBlockCell } from '@innovo/ui';
import { ApiError, busyMessageOf } from '@/shared/api';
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
        {/* A15: the zone once for the page (title block, track, history). */}
        <p className="mt-2 text-caption text-fg-muted">{formatTimeZone()}</p>
      </div>
    </div>
  );
}

/** What it did, notes and history: one surface with hairline-divided sections (v4 §14.2), not cards in cards. */
function FileSurface({ file }: { file: FileDetail }) {
  return (
    <div className="glass-card space-y-6 divide-y divide-hair rounded-[20px] p-6 [&>*:not(:first-child)]:pt-6">
      <FileSummarySection file={file} />
      <ExcelCheckSection file={file} />
      <FileNotesSection file={file} />
      <ImportHistory history={file.history} />
    </div>
  );
}

/** One file: its title block and lifecycle, what it did, its rows to review, its history and the admin actions. */
export function FileDetailPage({ fileId }: { fileId: string }) {
  const router = useRouter();
  const { can, isLoading: permissionsLoading } = usePermissions();
  const file = useFile(fileId);

  if (permissionsLoading || file.isPending) return <Skeleton className="h-64 w-full" />;
  if (!can('sync:manage')) return <p role="alert">{filesMessages.noAccess}</p>;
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
    <div className="space-y-6">
      <Link href="/import/files" className={cx(linkClass, 'self-start before:hidden')}>
        <Icon name="chevron-left" size={16} className="ui-nudge-start" />
        {m.back}
      </Link>
      <FileHeader file={f} onDeleted={() => router.push('/import/files')} />
      {f.status === 'WAITING' && <WaitingCard file={f} />}
      {f.status === 'REFUSED' && <RefusedCard file={f} />}
      <FileSurface file={f} />
      <ReviewRows fileId={f.id} />
    </div>
  );
}
