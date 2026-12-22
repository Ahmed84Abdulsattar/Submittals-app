import { Button, ErrorState, Textarea, formatDateTime } from '@innovo/ui';
import { useState } from 'react';
import type { RegisterAccess } from '../hooks/use-access';
import { useAddComment, useComments } from '../hooks/use-collaboration';
import { registerMessages } from '../messages';
import { busyMessageOf } from '@/shared/api';
import { PanelSkeleton } from './panel-skeleton';

const text = registerMessages.comments;

interface CommentsPanelProps {
  projectId: string;
  submittalId: string;
  access: RegisterAccess;
}

function NewComment({ projectId, submittalId }: Omit<CommentsPanelProps, 'access'>) {
  const [body, setBody] = useState('');
  const [failed, setFailed] = useState(false);
  const add = useAddComment(projectId, submittalId);
  const submit = () => {
    const trimmed = body.trim();
    if (trimmed === '') return;
    setFailed(false);
    add.mutate(trimmed, { onSuccess: () => setBody(''), onError: () => setFailed(true) });
  };
  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Textarea label={text.label} hint={text.hint} placeholder={text.placeholder} maxLength={4000} disabled={add.isPending} value={body} onChange={(e) => setBody(e.target.value)} />
      {failed && <p role="alert" className="text-sm font-medium">{text.failed}</p>}
      <div>
        <Button type="submit" loading={add.isPending} disabled={body.trim() === ''}>
          {text.submit}
        </Button>
      </div>
    </form>
  );
}

/** App-only comments on the row (never written to Excel). Reading needs `comments:read`, posting `comments:write`. */
export function CommentsPanel({ projectId, submittalId, access }: CommentsPanelProps) {
  const { data, isPending, isError, error, refetch } = useComments(projectId, submittalId);
  if (isPending) return <PanelSkeleton label={text.loading} />;
  if (isError) return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error)} onRetry={() => void refetch()} />;
  return (
    <div className="flex flex-col gap-4">
      {data.items.length === 0 ? (
        <p className="text-sm text-fg-muted">{text.empty}</p>
      ) : (
        <ul aria-label={text.heading} className="flex flex-col gap-2">
          {data.items.map((comment) => (
            <li key={comment.id} className="rounded-md border border-line p-3 text-sm">
              <p className="whitespace-pre-wrap break-words">{comment.body}</p>
              <p className="mt-1 text-xs text-fg-muted">
                {comment.author.name}, {formatDateTime(comment.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {access.has('comments:write') && <NewComment projectId={projectId} submittalId={submittalId} />}
    </div>
  );
}
