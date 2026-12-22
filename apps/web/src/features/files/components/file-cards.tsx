import Link from 'next/link';
import type { ReactNode } from 'react';
import type { FileSummary } from '@innovo/contracts';
import { Skeleton } from '@innovo/ui';
import { fileHref } from '../lib/href';
import { filesMessages as m } from '../messages';
import { FormatTag, ReviewCell, SubmittalsCell, UploadedCell } from './file-cells';
import { FileStatusChip } from './file-status-chip';

const LOADING_CARDS = 4;

function FileFact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-fg-muted">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

/** One file as a card. The whole card opens the file (stretched link); the status and review link stay clickable. */
function FileCard({ file, fixedProject }: { file: FileSummary; fixedProject: boolean }) {
  return (
    <li className="ui-row relative p-4 transition-colors duration-150 hover:bg-hover motion-reduce:transition-none">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            href={fileHref(file.id)}
            className="ui-focus font-medium [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-['']"
          >
            {file.fileName}
          </Link>
          <span className="mt-1 block">
            <FormatTag format={file.format} />
          </span>
        </div>
        <div className="relative z-10 shrink-0">
          <FileStatusChip status={file.status} />
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
        {!fixedProject && <FileFact label={m.columns.project}>{`${file.project.name} (${file.project.code})`}</FileFact>}
        {file.status === 'REFUSED' && file.refusedReason && <FileFact label={m.refusedReason}>{file.refusedReason}</FileFact>}
        <FileFact label={m.columns.log}>{m.logs[file.logType]}</FileFact>
        <FileFact label={m.columns.uploaded}>
          <UploadedCell file={file} />
        </FileFact>
        <FileFact label={m.columns.submittals}>
          <SubmittalsCell file={file} />
        </FileFact>
        {file.rowsToReview > 0 && (
          <FileFact label={m.columns.review}>
            <ReviewCell file={file} />
          </FileFact>
        )}
      </dl>
    </li>
  );
}

interface Props {
  files: readonly FileSummary[];
  loading: boolean;
  fixedProject: boolean;
  empty: ReactNode;
}

/** The files list below 768 px: stacked cards instead of a table. */
export function FileCards({ files, loading, fixedProject, empty }: Props) {
  if (loading) {
    return (
      <div aria-busy="true" className="space-y-3 p-4">
        {Array.from({ length: LOADING_CARDS }, (_, i) => (
          <Skeleton key={i} className="h-32 w-full" />
        ))}
      </div>
    );
  }
  if (files.length === 0) return <>{empty}</>;
  return (
    <ul aria-label={m.caption} className="divide-y divide-row">
      {files.map((f) => (
        <FileCard key={f.id} file={f} fixedProject={fixedProject} />
      ))}
    </ul>
  );
}
