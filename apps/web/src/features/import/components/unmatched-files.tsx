'use client';

import { useState } from 'react';
import type { UnmatchedFile } from '@innovo/contracts';
import { Button, Modal, formatDateTime, useToast } from '@innovo/ui';
import { useDeleteUnmatchedFile } from '../hooks/use-attention';
import { hubMessages } from '../hub-messages';

const m = hubMessages.unmatched;

/** The folder of a SharePoint path: the file name is already said beside it. */
const folderOf = ({ path, fileName }: UnmatchedFile): string =>
  path.endsWith(`/${fileName}`) ? path.slice(0, -fileName.length - 1) || '/' : path;

/** The question before one is deleted: a file still in SharePoint comes back, so it says what to do there. */
function DeleteDialog({ file, onClose }: { file: UnmatchedFile; onClose: () => void }) {
  const toast = useToast();
  const remove = useDeleteUnmatchedFile(() => {
    toast.show({ tone: 'success', title: m.deleted });
    onClose();
  });
  const footer = (
    <>
      <Button variant="secondary" disabled={remove.isPending} onClick={onClose}>
        {m.cancel}
      </Button>
      <Button variant="danger" loading={remove.isPending} disabled={remove.isPending} onClick={() => remove.mutate(file.id)}>
        {m.confirm}
      </Button>
    </>
  );
  return (
    <Modal open busy={remove.isPending} onClose={onClose} title={m.dialogTitle} footer={footer} size="sm">
      <div className="space-y-3 text-sm">
        <p className="font-medium [overflow-wrap:anywhere]">{file.fileName}</p>
        <p>{m.consequence}</p>
        <p>{m.comesBack}</p>
        {remove.isError && (
          <p role="alert" className="font-medium">
            {m.failed}
          </p>
        )}
      </div>
    </Modal>
  );
}

function UnmatchedFileItem({ file, onDelete }: { file: UnmatchedFile; onDelete: () => void }) {
  return (
    <li className="space-y-1 rounded-md border border-rejected bg-rejected-tint p-3 [overflow-wrap:anywhere]">
      <p className="text-sm font-medium">
        {file.fileName}{' '}
        <span className="font-normal text-fg-muted">
          {folderOf(file)} · {hubMessages.attention.failedWhen(formatDateTime(file.uploadedAt))}
        </span>
      </p>
      <p className="text-sm">{file.reason}</p>
      <Button size="sm" variant="secondary" aria-label={m.deleteFor(file.fileName)} onClick={onDelete}>
        {m.delete}
      </Button>
    </li>
  );
}

/** SharePoint files that name no project. They have no page of their own: corrected in SharePoint, or deleted here. */
export function UnmatchedFiles({ count = 0, files = [] }: { count?: number; files?: readonly UnmatchedFile[] }) {
  const [deleting, setDeleting] = useState<UnmatchedFile | null>(null);
  if (count === 0) return null;
  return (
    <section aria-label={m.title(count)} className="space-y-2">
      <h3 className="text-sm font-semibold">{m.title(count)}</h3>
      <p className="text-sm text-fg-muted">{m.hint}</p>
      <ul className="space-y-2">
        {files.map((f) => (
          <UnmatchedFileItem key={f.id} file={f} onDelete={() => setDeleting(f)} />
        ))}
      </ul>
      {count > files.length && <p className="text-sm text-fg-muted">{m.more(count - files.length)}</p>}
      {deleting && <DeleteDialog file={deleting} onClose={() => setDeleting(null)} />}
    </section>
  );
}
