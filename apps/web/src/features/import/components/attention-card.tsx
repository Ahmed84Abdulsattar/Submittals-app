'use client';

import Link from 'next/link';
import type { FileSummary, ImportAttention, MonthAwaitingClose, SharePointStatus } from '@innovo/contracts';
import { Card, ErrorState, Skeleton, inlineLinkClass, linkClass } from '@innovo/ui';
import { WaitingDecision, useDecideWaitingFile, waitingLine } from '@/shared/import';
import { fileHref } from '@/shared/navigation';
import { useCan } from '@/shared/session';
import { useImportAttention, useMonthsAwaitingClose } from '../hooks/use-attention';
import { AllFilesLink, FailedSyncs, MonthsToClose } from './attention-notices';
import { MissingLogs, SyncHealthNotice, syncNeedsAttention } from './sharepoint-notices';
import { UnmatchedFiles } from './unmatched-files';
import { useSharePointStatus } from '../hooks/use-sharepoint';
import { hubLogNames, hubMessages } from '../hub-messages';
import { busyMessageOf } from '@/shared/api';

const m = hubMessages.attention;

function WaitingFile({ file }: { file: FileSummary }) {
  const decide = useDecideWaitingFile(file.project.id);
  return (
    <li className="space-y-2 rounded-md border border-review bg-review-tint p-3">
      <p className="text-sm font-medium">
        <Link href={fileHref(file.id)} className={inlineLinkClass}>
          {file.fileName}
        </Link>{' '}
        <span className="font-normal text-fg-muted">
          {file.project.code} · {hubLogNames[file.logType]}
        </span>
      </p>
      <p className="text-sm">{waitingLine(file)}</p>
      <WaitingDecision
        inList
        file={file}
        pending={decide.isPending ? decide.variables.kind : null}
        error={decide.error}
        onReset={decide.reset}
        onDecide={(kind, onSuccess) => decide.mutate({ runId: file.waitingRunId, kind }, { onSuccess })}
      />
    </li>
  );
}

interface MonthsState {
  items: readonly MonthAwaitingClose[] | undefined;
  failed: boolean;
  retry: () => void;
}

function NothingNeedsAttention() {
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
      {data.waitingSyncs > data.waitingFiles.length && (
        <AllFilesLink status="WAITING">{m.waitingAll(data.waitingSyncs)}</AllFilesLink>
      )}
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

function AttentionContent({ data, months, sync }: { data: ImportAttention; months: MonthsState; sync: SharePointStatus | undefined }) {
  const monthCount = months.items?.length ?? 0;
  const clear = data.waitingSyncs === 0 && data.failedSyncs === 0 && data.rowsToReview === 0 && monthCount === 0;
  const synced = data.missingLogs === 0 && (data.unmatchedCount ?? 0) === 0 && !syncNeedsAttention(sync);
  if (clear && synced && !months.failed) return <NothingNeedsAttention />;
  return (
    <div className="space-y-4">
      <SyncHealthNotice status={sync} />
      <MissingLogs count={data.missingLogs} files={data.missingFiles} />
      <FailedSyncs count={data.failedSyncs} files={data.failedFiles} />
      <UnmatchedFiles count={data.unmatchedCount} files={data.unmatchedFiles} />
      <WaitingSyncs data={data} />
      <RowsToReview count={data.rowsToReview} />
      <MonthsToClose months={months.items} failed={months.failed} onRetry={months.retry} />
    </div>
  );
}

/**
 * Card 1 of the Import hub (admins): logs that could not be read, files without a project, waiting files with Confirm / Refuse, rows to review
 * and ended months not closed yet (D62: what used to come by e-mail), or "All clear".
 */
export function AttentionCard() {
  const attention = useImportAttention(true);
  const sync = useSharePointStatus();
  // The months list is for those who may close a month (snapshot:close); a disabled query never shows a skeleton.
  const awaiting = useMonthsAwaitingClose(useCan('snapshot:close'));
  const months: MonthsState = { items: awaiting.data?.items, failed: awaiting.isError, retry: () => void awaiting.refetch() };
  return (
    <Card title={m.title} description={m.description}>
      {(attention.isPending || awaiting.isLoading) && <Skeleton className="h-16 w-full" />}
      {attention.isError && <ErrorState title={m.error} message={busyMessageOf(attention.error)} onRetry={() => void attention.refetch()} />}
      {attention.data && !awaiting.isLoading && <AttentionContent data={attention.data} months={months} sync={sync.data} />}
    </Card>
  );
}
