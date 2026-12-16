import { useId } from 'react';
import { Tag, cx } from '@innovo/ui';
import { formatDate } from '@/shared/kpi';
import { ideasMessages as m } from '../messages';
import { IdeaDetail, type IdeaDetailProps } from './idea-detail';
import { IdeaStatusTag } from './idea-status-tag';
import { VoteButton } from './vote-button';

export interface IdeaRowProps extends IdeaDetailProps {
  open: boolean;
  /** Another idea is open: this one dims to 72 %. */
  dimmed: boolean;
  onToggle: () => void;
}

/**
 * One idea: its votes, then title and first lines as the button that reads it in place, and status, category, author
 * and comment count below. The details (and their comments request) exist only while the idea is open.
 */
export function IdeaRow({ open, dimmed, onToggle, ...detail }: IdeaRowProps) {
  const { idea, canWrite } = detail;
  const regionId = useId();
  return (
    <li className={cx('transition-opacity duration-(--motion-hover)', dimmed && 'opacity-72')}>
      <article className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 border-b border-hair py-4 sm:gap-x-4">
        <VoteButton idea={idea} canVote={canWrite} />
        <div className="min-w-0">
          <h2>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={regionId}
              data-idea-toggle={idea.id}
              onClick={onToggle}
              className="ui-focus -m-2 flex w-[calc(100%+1rem)] cursor-pointer flex-col items-start gap-1 rounded-xl p-2 text-start transition-colors duration-(--motion-hover) hover:bg-hover"
            >
              <span className="max-w-full break-words text-[1.0625rem] font-semibold leading-6 tracking-[-0.01em]">{idea.title}</span>
            </button>
          </h2>
          {!open && <p className="mt-1 line-clamp-2 break-words text-[0.9375rem] leading-6">{idea.description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-caption text-fg-muted">
            <IdeaStatusTag status={idea.status} />
            {idea.category !== null && <Tag tone="neutral">{idea.category}</Tag>}
            <span>{m.list.by(idea.author.name, formatDate(idea.createdAt))}</span>
            <span>{m.list.comments(idea.commentCount)}</span>
          </div>
          <div id={regionId} role="region" aria-label={idea.title} hidden={!open}>
            {open && <IdeaDetail {...detail} />}
          </div>
        </div>
      </article>
    </li>
  );
}
