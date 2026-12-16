'use client';

import { useEffect } from 'react';
import type { Idea } from '@innovo/contracts';
import { ideasMessages as m } from '../messages';
import { IdeaRow, type IdeaRowProps } from './idea-row';

interface IdeaListProps extends Pick<IdeaRowProps, 'canWrite' | 'canReview' | 'onEdit' | 'onDelete'> {
  ideas: readonly Idea[];
  /** The idea read in place (one at a time), null when all are closed. */
  openId: string | null;
  onToggle: (idea: Idea) => void;
  onCollapse: () => void;
}

/** Esc closes the open idea and returns focus to its row (unless a dialog above it handles the key first). */
function useEscape(openId: string | null, onCollapse: () => void) {
  useEffect(() => {
    if (openId === null) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[role="dialog"]')) return;
      onCollapse();
      document.querySelector<HTMLButtonElement>(`[data-idea-toggle="${CSS.escape(openId)}"]`)?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openId, onCollapse]);
}

/** The ideas in one column, in the order the API sends (most votes first), each read in place. */
export function IdeaList({ ideas, openId, onToggle, onCollapse, ...row }: IdeaListProps) {
  useEscape(openId, onCollapse);
  const opened = ideas.some((i) => i.id === openId);
  return (
    <ul aria-label={m.list.label} className="max-w-[45rem]">
      {ideas.map((idea) => (
        <IdeaRow
          key={idea.id}
          idea={idea}
          open={openId === idea.id}
          dimmed={opened && openId !== idea.id}
          onToggle={() => onToggle(idea)}
          {...row}
        />
      ))}
    </ul>
  );
}
