'use client';

import Link from 'next/link';
import type { FileSummary, ImportAttention, MonthAwaitingClose } from '@innovo/contracts';
import { Button, Card, ErrorState, Skeleton, inlineLinkClass, linkClass, useToast } from '@innovo/ui';
import { useCan } from '@/shared/session';
import { useDecideWaitingFile, useImportAttention, useMonthsAwaitingClose } from '../hooks/use-attention';
import { FailedSyncs, MonthsToClose } from './attention-notices';
import { hubLogNames, hubMessages } from '../hub-messages';
import { busyMessageOf } from '@/shared/api';

const m = hubMessages.attention;

function WaitingFile({ file }: { file: FileSummary }) {
  const decide = useDecideWaitingFile();
  const toast = useToast();
  const go = (kind: 'confirm' | 'reject') =>
    decide.mutate(
      { file, kind },
      { onSuccess: () => toast.show({ tone: 'success', title: kind === 'confirm' ? m.confirmed : m.rejected }) },
    );
  return (
    <li className="space-y-2 rounded-md border border-review bg-review-tint p-3">
      <p className="text-sm font-medium">
        <Link href={`/import/files/${encodeURIComponent(file.id)}`} className={inlineLinkClass}>
          {file.fileName}
        </Link>{' '}
        <span className="font-normal text-fg-muted">
          {file.project.code} · {hubLogNames[file.logType]}
        </span>
      </p>
      <p className="text-sm">{m.waitingLine(file.counts.added, file.counts.changed, file.counts.removed)}</p>
      {decide.isError && (
        <p role="alert" className="text-sm font-medium">
          {m.failed}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" loading={decide.isPending && decide.variables?.kind === 'confirm'} disabled={decide.isPending} aria-label={m.confirmFor(file.fileName)} onClick={() => go('confirm')}>
          {m.confirm}
        </Button>
        <Button size="sm" variant="danger" loading={decide.isPending && decide.variables?.kind === 'reject'} disabled={decide.isPending} aria-label={m.rejectFor(file.fileName)} onClick={() => go('reject')}>
          {m.reject}
        </Button>
      </div>
    </li>
  );
}

interface MonthsState {
  items: readonly MonthAwaitingClose[] | undefined;
  failed: boolean;
  retry: () => void;
}

function AllClear() {
  return (
    <div role="status">
      <p className="text-base font-semibold">{m.allClear}</p>
      <p className="text-sm text-fg-muted">{m.allClearHint}</p>
    </div>
  );
}

function WaitingSyncs({ data }: { data: ImportAttention }) {
  if (data.waitingSyncs === 0) return null;
  return (
    <section aria-label={m.waitingTitle(data.waitingSyncs)} className="space-y-2">
      <h3 className="text-sm font-semibold">{m.waitingTitle(data.waitingSyncs)}</h3>
      <ul className="space-y-2">
        {data.waitingFiles.map((f) => (
          <WaitingFile key={f.id} file={f} />
        ))}
      </ul>
    </section>
  );
}

function RowsToReview({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <section aria-label={m.review(count)} className="space-y-1">
      <h3 className="text-sm font-semibold">{m.review(count)}</h3>
      <p className="text-sm text-fg-muted">{m.reviewHint}</p>
      <Link href="/import/review" className={linkClass}>
        {m.reviewLink}
      </Link>
    </section>
  );
}

function Content({ data, months }: { data: ImportAttention; months: MonthsState }) {
  const monthCount = months.items?.length ?? 0;
  const clear = data.waitingSyncs === 0 && data.failedSyncs === 0 && data.rowsToReview === 0 && monthCount === 0;
  if (clear && !months.failed) return <AllClear />;
  return (
    <div className="space-y-4">
      <FailedSyncs count={data.failedSyncs} files={data.failedFiles} />
      <WaitingSyncs data={data} />
      <RowsToReview count={data.rowsToReview} />
      <MonthsToClose months={months.items} failed={months.failed} onRetry={months.retry} />
    </div>
  );
}

/**
 * Card 1 of the Import hub (admins): logs that could not be read, waiting files with Confirm / Refuse, rows to review
 * and ended months not closed yet (D62: what used to come by e-mail), or "All clear".
 */
export function AttentionCard() {
  const attention = useImportAttention(true);
  // The months list is for those who may close a month (snapshot:close); a disabled query never shows a skeleton.
  const awaiting = useMonthsAwaitingClose(useCan('snapshot:close'));
  const months: MonthsState = { items: awaiting.data?.items, failed: awaiting.isError, retry: () => void awaiting.refetch() };
  return (
    <Card title={m.title} description={m.description}>
      {(attention.isPending || awaiting.isLoading) && <Skeleton className="h-16 w-full" />}
      {attention.isError && <ErrorState title={m.error} message={busyMessageOf(attention.error)} onRetry={() => void attention.refetch()} />}
      {attention.data && !awaiting.isLoading && <Content data={attention.data} months={months} />}
    </Card>
  );
}
