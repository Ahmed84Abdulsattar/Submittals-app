'use client';

import type { Idea } from '@innovo/contracts';
import { Icon, cx, useToast } from '@innovo/ui';
import { useVote } from '../hooks/use-ideas';
import { reasonOf } from '../lib/reason';
import { ideasMessages as m } from '../messages';

function Count({ count }: { count: number }) {
  return (
    <>
      <span className="text-[1.0625rem] font-semibold leading-5 tabular-nums">{count}</span>{' '}
      <span className="text-xs leading-4">{m.vote.unit(count)}</span>
    </>
  );
}

const box = 'flex min-h-16 w-14 self-start flex-col items-center justify-center rounded-xl px-1 py-1.5 text-center';

/**
 * The votes of an idea and my own vote as a toggle (`aria-pressed`): one per user, pressing again takes it back. A
 * viewer reads the count only.
 */
export function VoteButton({ idea, canVote }: { idea: Idea; canVote: boolean }) {
  const toast = useToast();
  const vote = useVote();
  if (!canVote)
    return (
      <p className={cx(box, 'bg-tint text-fg')}>
        <Count count={idea.voteCount} />
      </p>
    );
  const toggle = () => {
    if (vote.isPending) return;
    vote.mutate(
      { ideaId: idea.id, voted: !idea.votedByMe },
      { onError: (error) => toast.show({ tone: 'error', title: reasonOf(error, m.vote.failed) }) },
    );
  };
  return (
    <button
      type="button"
      aria-pressed={idea.votedByMe}
      aria-label={m.vote.label(idea.voteCount, idea.title)}
      aria-busy={vote.isPending || undefined}
      onClick={toggle}
      className={cx(
        box,
        'ui-focus ui-press cursor-pointer border transition-colors duration-(--motion-hover)',
        idea.votedByMe
          ? 'border-approved bg-approved-tint text-fg'
          : 'border-field-edge bg-field text-fg hover:bg-field-hover',
      )}
    >
      <Icon name={idea.votedByMe ? 'check' : 'chevron-up'} size={16} />
      <Count count={idea.voteCount} />
    </button>
  );
}
