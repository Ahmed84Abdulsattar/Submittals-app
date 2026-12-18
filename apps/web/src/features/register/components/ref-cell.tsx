import type { Submittal } from '@innovo/contracts';
import { StatusChip } from '@innovo/ui';
import { registerMessages } from '../messages';
import { RowMarkers } from './row-markers';

const text = registerMessages.columns;

/** The attached revision tag "R0" (11 / 600, 4 px radius). */
export function RevTag({ rev }: { rev: number }) {
  return (
    <span className="inline-flex h-5 items-center rounded-[4px] bg-tint px-1.5 text-[11px] font-semibold leading-none text-fg-muted">
      {text.revTag(rev)}
    </span>
  );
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
 * A Ref with more than one revision shows a two-layer "stack" tag "R1 · 2" (Rev, then how many revisions); pressing
 * it (or `→` on the row) opens the revision ribbon under the row. A button, so a click on it never opens the drawer.
 */
function StackTag({ submittal: s, expanded, onToggle }: StackTagProps) {
  const count = s.revisionCount;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={text.revisionsToggle(s.rev, count, s.submittalRef)}
      title={count === undefined ? undefined : text.revisionCount(count)}
      onClick={() => onToggle(s.id)}
      className="ui-focus ui-press relative inline-flex h-5 cursor-pointer items-center rounded-[4px] bg-tint px-1.5 text-[11px] font-semibold leading-none text-fg-muted shadow-[2px_-2px_0_0_var(--color-hair)] hover:bg-tint-hover hover:text-fg aria-expanded:text-fg"
    >
      {text.revTag(s.rev)}
      {count !== undefined && (
        <span data-testid="revision-count" className="ms-1 font-medium">
          · {count}
        </span>
      )}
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
      <MarkerLine submittal={s} />
    </span>
  );
}

function MarkerLine({ submittal: s }: { submittal: Submittal }) {
  const any = s.revisionState !== 'L' || s.source === 'LEGACY' || s.retired || s.removedFromSource || s.correctedInApp;
  if (!any) return null;
  return (
    <span className="flex flex-wrap items-center gap-1">
      <RowMarkers submittal={s} />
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
        <span className="whitespace-nowrap text-xs text-fg-muted" title={text.daysInReview(s.daysUnderReview)}>
          {text.days(s.daysUnderReview)}
        </span>
      )}
    </span>
  );
}
