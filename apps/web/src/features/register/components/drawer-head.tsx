import type { Project, Submittal } from '@innovo/contracts';
import { Badge, IconButton, formatTimeZone } from '@innovo/ui';
import type { RefObject } from 'react';
import { statusDescriptor } from '@/shared/project';
import type { DrawerNav } from '../hooks/use-drawer-nav';
import { registerMessages } from '../messages';
import { RowMarkers } from './row-markers';

const text = registerMessages.drawer;
const states = registerMessages.facts.revisionStates;

interface DrawerHeadProps {
  project: Project;
  submittal: Submittal;
  nav: DrawerNav;
  onOpen: (id: string) => void;
  /** Marks this drawer for its keyboard shortcuts. */
  anchor: RefObject<HTMLDivElement | null>;
}

/** Previous / next on the page (`[` `]`), with the position "3 of 24 on this page". */
function PrevNext({ nav, onOpen }: Pick<DrawerHeadProps, 'nav' | 'onOpen'>) {
  if (nav.total < 2 || nav.at === 0) return null;
  return (
    <div className="flex items-center gap-1">
      <span className="me-1 text-xs text-fg-muted">{text.position(nav.at, nav.total)}</span>
      <IconButton
        icon="chevron-up"
        label={text.previous}
        aria-keyshortcuts="[ ArrowUp"
        disabled={nav.previousId === null}
        onClick={() => nav.previousId && onOpen(nav.previousId)}
      />
      <IconButton
        icon="chevron-down"
        label={text.next}
        aria-keyshortcuts="] ArrowDown"
        disabled={nav.nextId === null}
        onClick={() => nav.nextId && onOpen(nav.nextId)}
      />
    </div>
  );
}

/**
 * Under the drawer title (the Ref, 20 / 600): the status chip with its long name, "Rev 1 · Latest", the row's other
 * markers, then "Times in UTC" (said once for every time in the panel, audit A15) and previous / next. The chip carries
 * the shared-element name target of the row's status.
 */
export function DrawerHead({ project, submittal: s, nav, onOpen, anchor }: DrawerHeadProps) {
  return (
    <div ref={anchor} className="flex flex-wrap items-center gap-2">
      <span data-vt-status-target={s.id} className="inline-flex">
        <Badge status={statusDescriptor(project, s.status)} display="full" />
      </span>
      <span className="inline-flex h-6 items-center rounded-[4px] bg-tint px-2 text-xs font-semibold text-fg-muted">
        {text.revState(s.rev, states[s.revisionState])}
      </span>
      <RowMarkers submittal={s} hideRevision />
      <span className="ms-auto flex items-center gap-3">
        <span className="text-xs text-fg-muted">{formatTimeZone()}</span>
        <PrevNext nav={nav} onOpen={onOpen} />
      </span>
    </div>
  );
}
