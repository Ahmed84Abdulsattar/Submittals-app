'use client';

import Link from 'next/link';
import type { FileStatus, FileSummary, MonthAwaitingClose } from '@innovo/contracts';
import { ErrorState, formatDateTime, inlineLinkClass, linkClass } from '@innovo/ui';
import { formatMonth } from '@/shared/kpi';
import { hubLogNames, hubMessages } from '../hub-messages';

const m = hubMessages.attention;

/** A log whose newest file could not be read: project, log, when, why in plain words, and the file's details page. */
function FailedFile({ file }: { file: FileSummary }) {
  return (
    <li className="space-y-1 rounded-md border border-rejected bg-rejected-tint p-3">
      <p className="text-sm font-medium">
        <Link href={`/import/files/${encodeURIComponent(file.id)}`} className={inlineLinkClass}>
          {file.fileName}
        </Link>{' '}
        <span className="font-normal text-fg-muted">
          {file.project.code} · {hubLogNames[file.logType]} · {m.failedWhen(formatDateTime(file.uploadedAt))}
        </span>
      </p>
      <p className="text-sm">{file.refusedReason ?? m.failedNoReason}</p>
    </li>
  );
}

/** The files with this status on the Files page: the rest of a list that shows only the newest five. */
export function AllFilesLink({ status, children }: { status: FileStatus; children: string }) {
  return (
    <Link href={`/import/files?status=${status}`} className={linkClass}>
      {children}
    </Link>
  );
}

/** D62 (no e-mail): the failed syncs an admin used to be told about by mail. */
export function FailedSyncs({ count, files }: { count: number; files: readonly FileSummary[] }) {
  if (count === 0) return null;
  return (
    <section aria-label={m.failedTitle(count)} className="space-y-2">
      <h3 className="text-sm font-semibold">{m.failedTitle(count)}</h3>
      <p className="text-sm text-fg-muted">{m.failedHint}</p>
      <ul className="space-y-2">
        {files.map((f) => (
          <FailedFile key={f.id} file={f} />
        ))}
      </ul>
      {count > files.length && <AllFilesLink status="REFUSED">{m.failedAll}</AllFilesLink>}
    </section>
  );
}

/** Month-end opened on that project and month: where it is closed. */
function monthEndHref({ project, month }: MonthAwaitingClose): string {
  const params = new URLSearchParams({ project: project.id, month });
  return `/month-end?${params.toString()}`;
}

interface MonthsToCloseProps {
  months: readonly MonthAwaitingClose[] | undefined;
  failed: boolean;
  onRetry: () => void;
}

/** The newest open months shown here; the rest are behind one link (a new site can have years of them). */
const MONTHS_SHOWN = 5;

/** D62 (no reminder e-mail): the newest ended months not closed yet, each a link to Month-end where it is closed. */
export function MonthsToClose({ months, failed, onRetry }: MonthsToCloseProps) {
  if (failed) return <ErrorState title={m.monthsError} onRetry={onRetry} />;
  if (!months || months.length === 0) return null;
  return (
    <section aria-label={m.monthsTitle(months.length)} className="space-y-2">
      <h3 className="text-sm font-semibold">{m.monthsTitle(months.length)}</h3>
      <p className="text-sm text-fg-muted">{m.monthsHint}</p>
      <ul className="space-y-1">
        {months.slice(0, MONTHS_SHOWN).map((item) => {
          const logs = item.logTypes.map((t) => hubLogNames[t]).join(', ');
          return (
            <li key={`${item.project.id}-${item.month}`} className="text-sm">
              <Link href={monthEndHref(item)} className={inlineLinkClass}>
                {m.monthLink(item.project.code, formatMonth(item.month), logs)}
              </Link>
            </li>
          );
        })}
      </ul>
      {months.length > MONTHS_SHOWN && (
        <Link href="/month-end" className={linkClass}>
          {m.monthsAll(months.length)}
        </Link>
      )}
    </section>
  );
}
