'use client';

import { useId, useState } from 'react';
import { MAX_IDEA_COMMENT, type IdeaComment } from '@innovo/contracts';
import { Button, ErrorState, Spinner, Textarea, useToast } from '@innovo/ui';
import { busyMessageOf } from '@/shared/api';
import { formatDateTime } from '@/shared/kpi';
import { useAddIdeaComment, useDeleteIdeaComment, useIdeaComments } from '../hooks/use-idea-comments';
import { reasonOf } from '../lib/reason';
import { ideasMessages } from '../messages';
import { ConfirmDelete } from './confirm-delete';

const m = ideasMessages.comments;

function CommentForm({ ideaId }: { ideaId: string }) {
  const [text, setText] = useState('');
  const add = useAddIdeaComment(ideaId);
  const body = text.trim();
  return (
    <form
      noValidate
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (body !== '' && !add.isPending) add.mutate(body, { onSuccess: () => setText('') });
      }}
    >
      <Textarea label={m.field} value={text} rows={2} maxLength={MAX_IDEA_COMMENT} onChange={(e) => setText(e.target.value)} />
      {add.isError && (
        <p role="alert" className="text-sm font-medium">
          {reasonOf(add.error, m.failed)}
        </p>
      )}
      <div>
        <Button type="submit" size="sm" variant="secondary" loading={add.isPending} disabled={body === ''}>
          {m.submit}
        </Button>
      </div>
    </form>
  );
}

function CommentItem({ comment, onDelete }: { comment: IdeaComment; onDelete: (comment: IdeaComment) => void }) {
  const when = formatDateTime(comment.createdAt);
  return (
    <li className="rounded-md border border-line p-3 text-sm">
      <p className="whitespace-pre-wrap break-words">{comment.text}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <p className="text-xs text-fg-muted">
          {comment.author.name}, {when}
        </p>
        {comment.canDelete && (
          <Button size="sm" variant="ghost" icon="trash" className="ms-auto" aria-label={m.deleteLabel(comment.author.name, when)} onClick={() => onDelete(comment)}>
            {ideasMessages.delete}
          </Button>
        )}
      </div>
    </li>
  );
}

/** Deletes one comment after a confirmation (offered only where the API says `canDelete`). */
function DeleteComment({ comment, onClose }: { comment: IdeaComment; onClose: () => void }) {
  const text = ideasMessages.removeComment;
  const toast = useToast();
  const remove = useDeleteIdeaComment(comment.ideaId);
  const confirm = () =>
    remove.mutate(comment.id, {
      onSuccess: () => {
        toast.show({ tone: 'success', title: text.done });
        onClose();
      },
      onError: (error) => toast.show({ tone: 'error', title: reasonOf(error, text.failed) }),
    });
  return <ConfirmDelete title={text.title} text={text} pending={remove.isPending} onConfirm={confirm} onClose={onClose} />;
}

function CommentList({ ideaId, labelledBy }: { ideaId: string; labelledBy: string }) {
  const { data, isPending, error, refetch } = useIdeaComments(ideaId);
  const [removing, setRemoving] = useState<IdeaComment | null>(null);
  if (isPending) return <Spinner label={m.loading} />;
  if (error) return <ErrorState title={m.loadFailed} message={busyMessageOf(error)} onRetry={() => void refetch()} />;
  if (data.items.length === 0) return <p className="text-sm text-fg-muted">{m.empty}</p>;
  return (
    <>
      <ul aria-labelledby={labelledBy} className="flex flex-col gap-2">
        {data.items.map((comment) => (
          <CommentItem key={comment.id} comment={comment} onDelete={setRemoving} />
        ))}
      </ul>
      {removing !== null && <DeleteComment comment={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

/** The comments of an idea, newest last, and the form below them (not for viewers). */
export function IdeaComments({ ideaId, canComment }: { ideaId: string; canComment: boolean }) {
  const headingId = useId();
  return (
    <section className="space-y-3">
      <h3 id={headingId} className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-fg-muted">
        {m.heading}
      </h3>
      <CommentList ideaId={ideaId} labelledBy={headingId} />
      {canComment && <CommentForm ideaId={ideaId} />}
    </section>
  );
}
