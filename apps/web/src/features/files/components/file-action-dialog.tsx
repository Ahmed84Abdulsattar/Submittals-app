'use client';

import type { FileAction, FileActionPreview } from '@innovo/contracts';
import { Button, ErrorState, Modal, Skeleton, useToast } from '@innovo/ui';
import { useFileAction, useFileActionPreview } from '../hooks/use-files';
import { actionMessages, dialogMessages as d } from '../messages';
import { busyMessageOf } from '@/shared/api';

interface Props {
  fileId: string;
  action: FileAction;
  onClose: () => void;
  /** Called after the action worked (a delete leaves the file page). */
  onDone: (action: FileAction) => void;
}

function removedLine(p: FileActionPreview) {
  return d.removed({
    submittals: p.submittalsAffected,
    comments: p.commentsAffected,
    corrections: p.correctionsAffected,
    attachments: p.attachmentsAffected,
  });
}

function Consequence({ action, preview }: { action: FileAction; preview: FileActionPreview }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="font-medium">{preview.consequence}</p>
      {!preview.allowed && <p role="alert">{preview.reason ?? d.notAllowed}</p>}
      {preview.allowed && preview.willUse && <p>{d.willUse(preview.willUse.fileName)}</p>}
      {preview.allowed && preview.logBecomesEmpty && <p>{d.emptyLog}</p>}
      {preview.allowed && action !== 'DELETE' && preview.submittalsAffected > 0 && <p>{d.affected[action](preview.submittalsAffected)}</p>}
      {preview.allowed && action === 'DELETE' && removedLine(preview) && <p>{removedLine(preview)}</p>}
      {preview.allowed && preview.permanent && <p className="font-medium">{d.permanent}</p>}
    </div>
  );
}

/**
 * The confirm dialog of Undo import, Use this file again and Delete. It first asks the server what the action would do
 * and states exactly that; nothing changes until the administrator confirms.
 */
export function FileActionDialog({ fileId, action, onClose, onDone }: Props) {
  const toast = useToast();
  const preview = useFileActionPreview(fileId, action);
  const run = useFileAction(fileId, action);
  const msg = actionMessages[action];
  const ready = preview.data?.allowed === true;
  const go = () =>
    run.mutate(undefined, {
      onSuccess: () => {
        toast.show({ tone: 'success', title: msg.done });
        onDone(action);
        onClose();
      },
    });
  const footer = (
    <>
      <Button variant="secondary" disabled={run.isPending} onClick={onClose}>
        {d.cancel}
      </Button>
      <Button variant="danger" loading={run.isPending} disabled={!ready} onClick={go}>
        {msg.confirm}
      </Button>
    </>
  );
  return (
    <Modal open busy={run.isPending} onClose={onClose} title={msg.title} footer={footer} size="sm">
      {preview.isPending && <Skeleton className="h-20 w-full" />}
      {preview.isError && <ErrorState title={d.previewError} message={busyMessageOf(preview.error)} onRetry={() => void preview.refetch()} />}
      {preview.data && <Consequence action={action} preview={preview.data} />}
      {run.isError && (
        <p role="alert" className="mt-3 text-sm font-medium">
          {msg.failed}
        </p>
      )}
    </Modal>
  );
}
