import { Button, ErrorState, Textarea, formatDateTime } from '@innovo/ui';
import { useState } from 'react';
import type { SubmittalComment } from '@innovo/contracts';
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

interface OlderCommentsProps {
  shown: number;
  total: number;
  loading: boolean;
  /** The last try to bring older comments failed: the comments shown stay, with a line that says so. */
  failed: boolean;
  onMore: () => void;
}

/**
 * The comments before the ones shown: how many are shown of how many, and the button that brings the next page.
 * When that fails, an alert line beside it with Retry; what is shown stays.
 */
function OlderComments({ shown, total, loading, failed, onMore }: OlderCommentsProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button variant="secondary" size="sm" loading={loading} onClick={onMore}>
        {text.showOlder}
      </Button>
      {failed && !loading ? (
        <p role="alert" className="m-0 flex flex-wrap items-center gap-x-2 text-sm font-medium">
          {text.olderFailed}
          <Button variant="secondary" size="sm" onClick={onMore}>
            {text.retry}
          </Button>
        </p>
      ) : (
        <p role="status" className="m-0 text-xs text-fg-muted">{text.shown(shown, total)}</p>
      )}
    </div>
  );
}

function CommentList({ comments }: { comments: readonly SubmittalComment[] }) {
  return (
    <ul aria-label={text.heading} className="flex flex-col gap-2">
      {comments.map((comment) => (
        <li key={comment.id} className="rounded-md border border-line p-3 text-sm">
          <p className="whitespace-pre-wrap break-words">{comment.body}</p>
          <p className="mt-1 text-xs text-fg-muted">
            {comment.author.name}, {formatDateTime(comment.createdAt)}
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * App-only comments on the row (never written to Excel). Reading needs `comments:read`, posting `comments:write`.
 * The latest comments show first, oldest to newest with the newest above the form; older ones come a page at a time.
 */
export function CommentsPanel({ projectId, submittalId, access }: CommentsPanelProps) {
  const thread = useComments(projectId, submittalId);
  const { comments, total } = thread;
  if (thread.isPending) return <PanelSkeleton label={text.loading} />;
  if (thread.isError && comments.length === 0) {
    return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(thread.error)} onRetry={() => void thread.refetch()} />;
  }
  return (
    <div className="flex flex-col gap-4">
      {thread.hasNextPage && (
        <OlderComments
          shown={comments.length}
          total={total}
          loading={thread.isFetchingNextPage}
          failed={thread.isFetchNextPageError}
          onMore={() => void thread.fetchNextPage()}
        />
      )}
      {comments.length === 0 ? <p className="text-sm text-fg-muted">{text.empty}</p> : <CommentList comments={comments} />}
      {access.has('comments:write') && <NewComment projectId={projectId} submittalId={submittalId} />}
    </div>
  );
}
