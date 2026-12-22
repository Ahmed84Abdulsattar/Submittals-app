import type { Attachment } from '@innovo/contracts';
import { Button, ErrorState, formatDateTime, useToast } from '@innovo/ui';
import { useRef } from 'react';
import type { RegisterAccess } from '../hooks/use-access';
import {
  useAttachments,
  useDeleteAttachment,
  useDownloadAttachment,
  useUploadAttachment,
} from '../hooks/use-collaboration';
import { downloadBlob } from '@/shared/download';
import { registerMessages } from '../messages';
import { busyMessageOf } from '@/shared/api';
import { PanelSkeleton } from './panel-skeleton';

const text = registerMessages.attachments;

interface AttachmentsPanelProps {
  projectId: string;
  submittalId: string;
  access: RegisterAccess;
}

function sizeLabel(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface ItemProps extends AttachmentsPanelProps {
  attachment: Attachment;
}

function ItemActions({ attachment: a, projectId, submittalId, access }: ItemProps) {
  const toast = useToast();
  const download = useDownloadAttachment(projectId, submittalId);
  const remove = useDeleteAttachment(projectId, submittalId);
  const fail = (description: string) => toast.show({ tone: 'error', title: text.heading, description });
  const save = () =>
    download.mutate(a.id, { onSuccess: (blob) => downloadBlob(blob, a.fileName), onError: () => fail(text.downloadFailed) });
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="secondary" icon="download" aria-label={text.download(a.fileName)} loading={download.isPending} disabled={remove.isPending} onClick={save}>
        {text.downloadButton}
      </Button>
      {access.has('attachments:write') && (
        <Button
          size="sm"
          variant="secondary"
          aria-label={text.remove(a.fileName)}
          loading={remove.isPending}
          disabled={download.isPending}
          onClick={() => remove.mutate(a.id, { onError: () => fail(text.removeFailed) })}
        >
          {text.removeButton}
        </Button>
      )}
    </div>
  );
}

function AttachmentItem(props: ItemProps) {
  const { attachment: a } = props;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line p-3 text-sm">
      <div className="min-w-0">
        <p className="break-words font-medium">{a.fileName}</p>
        <p className="text-xs text-fg-muted">{text.meta(sizeLabel(a.sizeBytes), a.uploadedBy.name, formatDateTime(a.createdAt))}</p>
      </div>
      <ItemActions {...props} />
    </li>
  );
}

function Upload({ projectId, submittalId }: Omit<AttachmentsPanelProps, 'access'>) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const upload = useUploadAttachment(projectId, submittalId);
  return (
    <div className="flex flex-col gap-1">
      <input
        ref={input}
        type="file"
        className="sr-only"
        aria-label={text.upload}
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) upload.mutate(file, { onError: () => toast.show({ tone: 'error', title: text.heading, description: text.uploadFailed }) });
        }}
      />
      <div>
        <Button variant="secondary" icon="plus" loading={upload.isPending} onClick={() => input.current?.click()}>
          {text.upload}
        </Button>
      </div>
      <p className="text-xs text-fg-muted">{text.uploadHint}</p>
    </div>
  );
}

/** App-only attachments of the row. Listing needs `attachments:read`; adding and removing `attachments:write`. */
export function AttachmentsPanel(props: AttachmentsPanelProps) {
  const { projectId, submittalId, access } = props;
  const { data, isPending, isError, error, refetch } = useAttachments(projectId, submittalId);
  if (isPending) return <PanelSkeleton label={text.loading} />;
  if (isError) return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error)} onRetry={() => void refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      {data.items.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ul aria-label={text.heading} className="flex flex-col gap-2">
          {data.items.map((a) => (
            <AttachmentItem key={a.id} {...props} attachment={a} />
          ))}
        </ul>
      )}
      {access.has('attachments:write') && <Upload projectId={projectId} submittalId={submittalId} />}
    </div>
  );
}
