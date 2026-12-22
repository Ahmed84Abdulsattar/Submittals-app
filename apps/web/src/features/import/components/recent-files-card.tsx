'use client';

import Link from 'next/link';
import type { FileStatus } from '@innovo/contracts';
import { Badge, Card, EmptyState, ErrorState, Skeleton, Tooltip, formatDateTime, inlineLinkClass, linkClass, type StatusDescriptor } from '@innovo/ui';
import { useImportAttention } from '../hooks/use-attention';
import { hubLogNames, hubMessages, hubStatusHints, hubStatusNames } from '../hub-messages';
import { busyMessageOf } from '@/shared/api';
import { fileHref } from '@/shared/navigation';

const m = hubMessages.recent;

const tones: Record<FileStatus, StatusDescriptor['tone']> = {
  IN_USE: 'approved',
  WAITING: 'underReview',
  REPLACED: 'information',
  UNDONE: 'terminated',
  REFUSED: 'rejected',
};

function Status({ status }: { status: FileStatus }) {
  return (
    <Tooltip content={hubStatusHints[status]}>
      <button type="button" className="ui-focus cursor-pointer rounded-full">
        <Badge display="label" status={{ code: status, label: hubStatusNames[status], tone: tones[status] }} />
      </button>
    </Tooltip>
  );
}

/** Card 2 of the Import hub: the last five files and a link to all of them. */
export function RecentFilesCard() {
  const recent = useImportAttention(true);
  const files = recent.data?.recentFiles ?? [];
  return (
    <Card
      title={m.title}
      description={m.description}
      actions={
        <Link href="/import/files" className={linkClass}>
          {m.all}
        </Link>
      }
    >
      {recent.isPending && <Skeleton className="h-24 w-full" />}
      {recent.isError && <ErrorState title={m.error} message={busyMessageOf(recent.error)} onRetry={() => void recent.refetch()} />}
      {recent.data && files.length === 0 && <EmptyState title={m.empty.title} description={m.empty.description} graphic={false} />}
      {files.length > 0 && (
        <ul className="divide-y divide-line">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <Link href={fileHref(f.id)} className={`${inlineLinkClass} break-words text-sm font-medium`}>
                  {f.fileName}
                </Link>
                <p className="text-xs text-fg-muted">
                  {/* One separator for the whole app: the middle dot (the hyphen read like part of the file name). */}
                  {[f.project.code, hubLogNames[f.logType], formatDateTime(f.uploadedAt), f.uploadedBy ? m.uploadedBy(f.uploadedBy.name) : m.sharePoint].join(' · ')}
                </p>
              </div>
              <Status status={f.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
