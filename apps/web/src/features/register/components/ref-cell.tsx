import type { Submittal } from '@innovo/contracts';
import { Icon, StatusChip } from '@innovo/ui';
import { registerMessages } from '../messages';
import { MarkerIcons } from './marker-icons';

const text = registerMessages.columns;

/** The revision as plain muted text, "Rev 0" (12 / 500): a tag is kept for states, not for numbers. */
export function RevTag({ rev }: { rev: number }) {
  return <span className="whitespace-nowrap text-xs font-medium text-fg-muted">{text.revTag(rev)}</span>;
}

interface StackTagProps {
  submittal: Submittal;
  expanded: boolean;
  onToggle: (id: string) => void;
}

/**
 * Whether the Ref has earlier revisions: the API's `revisionCount` (D39). Rows frozen in a snapshot before it existed
 * have no count (unknown): they keep the stack tag when Rev > 0, without a number.
 */
function hasStack(s: Submittal): boolean {
  return s.revisionCount === undefined ? s.rev > 0 : s.revisionCount > 1;
}

/**
 * A Ref with more than one revision shows "Rev 1 · 2" (Rev, then how many revisions) as a text button with a chevron;
 * pressing it (or `→` on the row) opens the revision ribbon under the row. A button, so a click on it never opens the
 * drawer. Its accessible name says what it does, so it needs no hover-only tooltip.
 */
function StackTag({ submittal: s, expanded, onToggle }: StackTagProps) {
  const count = s.revisionCount;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={text.revisionsToggle(s.rev, count, s.submittalRef)}
      onClick={() => onToggle(s.id)}
      className="ui-focus inline-flex min-h-6 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-sm px-1 text-xs font-medium text-fg-muted transition-colors duration-(--motion-hover) hover:bg-hover hover:text-fg aria-expanded:text-fg"
    >
      {text.revTag(s.rev)}
      {count !== undefined && (
        <span data-testid="revision-count" className="ms-1">
          · {count}
        </span>
      )}
      <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} />
    </button>
  );
}

export interface RefCellProps {
  submittal: Submittal;
  expanded: boolean;
  onToggleRevisions: (id: string) => void;
}

/** Ref 14 / 600 with the Rev attached, then the row's markers on a second line (one log at a time: no log tag, D40). */
export function RefCell({ submittal: s, expanded, onToggleRevisions }: RefCellProps) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span data-vt-ref={s.id} className="min-w-0 font-semibold wrap-anywhere">
          {s.submittalRef}
        </span>
        {hasStack(s) ? (
          <StackTag submittal={s} expanded={expanded} onToggle={onToggleRevisions} />
        ) : (
          <RevTag rev={s.rev} />
        )}
      </span>
      <MarkerIcons submittal={s} />
    </span>
  );
}


/**
 * Status chip (28 px) and how long the row has been in it ("12 d", from the API's days under review), muted. The name of
 * the status comes with the row (its own project's list), so a page of many projects needs no project to show it.
 */
export function StatusCell({ submittal: s }: { submittal: Submittal }) {
  if (s.status === null) return <span className="text-fg-muted">-</span>;
  return (
    <span className="inline-flex items-center gap-2">
      <span data-vt-status={s.id} className="inline-flex">
        <StatusChip code={s.status} description={s.statusDescription ?? s.status} size="md" />
      </span>
      {s.daysUnderReview !== null && (
        <span className="whitespace-nowrap text-xs text-fg-muted">
          <span aria-hidden="true">{text.days(s.daysUnderReview)}</span>
          <span className="sr-only">{text.daysInReview(s.daysUnderReview)}</span>
        </span>
      )}
    </span>
  );
}
