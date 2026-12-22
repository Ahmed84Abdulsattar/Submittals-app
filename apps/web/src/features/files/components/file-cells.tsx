import Link from 'next/link';
import type { FileSummary } from '@innovo/contracts';
import { Icon, Tag, Tooltip, cx, formatCount, formatDateTime, formatRelative } from '@innovo/ui';
import { fileHref } from '../lib/href';
import { FileStatusChip } from './file-status-chip';
import { filesMessages as m } from '../messages';

/** "Old format" tag: shown only for an old-format file (the current template is the norm, so it carries no tag). */
export function FormatTag({ format }: { format: FileSummary['format'] }) {
  if (format !== 'LEGACY') return null;
  return (
    <Tag tone="neutral" icon="history">
      {m.formats.LEGACY}
    </Tag>
  );
}

/** Where the file came from: a manual upload or SharePoint (glyph + text for assistive tech). */
function SourceGlyph({ origin }: { origin: FileSummary['origin'] }) {
  const label = origin === 'SHAREPOINT' ? m.origins.SHAREPOINT : m.origins.UPLOAD;
  return (
    <Tooltip content={label} className="inline-flex shrink-0">
      <span className="inline-flex text-fg-muted">
        <Icon name={origin === 'SHAREPOINT' ? 'layers' : 'import'} size={16} />
        <span className="sr-only">{label}</span>
      </span>
    </Tooltip>
  );
}

/**
 * File name (14 / 500, wrapping to two lines at most) with its source glyph and the old-format tag.
 * In a version stack, history files (depth 1) sit 24 px in on a 1 px connector, in muted ink.
 */
export function FileNameCell({ file, depth = 0 }: { file: FileSummary; depth?: 0 | 1 }) {
  return (
    <span
      data-file-row={file.id}
      data-depth={depth}
      className={cx('block min-w-36', depth === 1 && 'ms-6 border-s border-hair ps-3 text-fg-muted')}
    >
      <span className="flex items-start gap-2">
        <SourceGlyph origin={file.origin} />
        <span data-file-name className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">
          {file.fileName}
        </span>
      </span>
      {file.format === 'LEGACY' && (
        <span className="mt-1 block">
          <FormatTag format={file.format} />
        </span>
      )}
    </span>
  );
}

/** List view: the project code as a tag, the name, and the log. */
export function ProjectCell({ file }: { file: FileSummary }) {
  return (
    <span className="block min-w-28">
      <span className="flex items-center gap-2">
        <span className="rounded-sm border border-hair px-1.5 text-xs font-semibold">{file.project.code}</span>
        <span className="line-clamp-2 [overflow-wrap:anywhere]">{file.project.name}</span>
      </span>
      <span className="block text-xs text-fg-muted">{m.logs[file.logType]}</span>
    </span>
  );
}

/** Relative upload time and who; the absolute time and the Excel save time are read out, and shown on the file's page. */
export function UploadedCell({ file }: { file: FileSummary }) {
  const tip = `${formatDateTime(file.uploadedAt)} · ${m.excelSaved(formatDateTime(file.lastModifiedAt))}`;
  return (
    <span className="block min-w-24">
      <time dateTime={file.uploadedAt} className="block">
        {formatRelative(file.uploadedAt)}
        <span className="sr-only">, {tip}</span>
      </time>
      <span className="block text-xs text-fg-muted">{file.uploadedBy?.name ?? m.sharePointUser}</span>
    </span>
  );
}

type Kind = 'added' | 'changed' | 'removed';
const INKS: Record<Kind, string> = { added: 'text-approved', changed: '', removed: 'text-rejected' };

/**
 * "40 added ·": the number at 500 in its ink (added approved, removed rejected), a zero part in the zero ink as a
 * whole. The separating dot stays with its part (one unbreakable unit), so a line never starts or ends on a bare dot.
 */
function Count({ value, kind, last }: { value: number; kind: Kind; last?: boolean }) {
  return (
    <span className={cx('whitespace-nowrap', value === 0 && 'text-fg-zero')}>
      <span className={cx('tabular-nums', value !== 0 && cx('font-medium', INKS[kind]))}>{formatCount(value)}</span>
      {` ${m.countWords[kind]}`}
      {!last && <span aria-hidden="true" className="text-fg-muted">{' ·'}</span>}
    </span>
  );
}

/** Submittals as "40 added · 2 changed · 0 removed" (D54: words, not glyphs); plain inline text, wrapping between parts. */
export function SubmittalsCell({ file }: { file: FileSummary }) {
  const c = file.counts;
  return (
    <span className="text-sm">
      <Count value={c.added} kind="added" /> <Count value={c.changed} kind="changed" />{' '}
      <Count value={c.removed} kind="removed" last />
    </span>
  );
}

/** A badge link to the rows to review, only when there are any. */
export function ReviewCell({ file }: { file: FileSummary }) {
  if (file.rowsToReview === 0) return null;
  return (
    <Link
      href={`${fileHref(file.id)}#review`}
      onClick={(e) => e.stopPropagation()}
      aria-label={m.reviewLink(file.rowsToReview)}
      className="ui-focus ui-press relative z-10 inline-flex min-h-7 min-w-7 items-center justify-center rounded-full border border-review bg-review-tint px-2 text-xs font-semibold tabular-nums"
    >
      {file.rowsToReview}
    </Link>
  );
}

/** The status chip; a refused file also says why, in the server's words (two lines; the file's page has it in full). */
export function StatusCell({ file }: { file: FileSummary }) {
  return (
    <span className="block min-w-28">
      <FileStatusChip status={file.status} />
      {file.status === 'REFUSED' && file.refusedReason && (
        <span className="mt-1 block max-w-56 text-xs">
          <span className="sr-only">{m.refusedReason}: </span>
          <span className="line-clamp-2 [overflow-wrap:anywhere]">
            {file.refusedReason}
          </span>
        </span>
      )}
    </span>
  );
}
