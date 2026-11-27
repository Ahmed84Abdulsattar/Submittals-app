import { ISSUE_STATUS_LABELS, type IssueStatus } from '@innovo/contracts';
import { Icon, cx, toneStyles, type IconName } from '@innovo/ui';

interface StatusLook {
  icon: IconName;
  /** Option A status tokens: sand gold (attention) for open work, the approved green for done. */
  surface: string;
}

/**
 * Open and Reopened share the attention colour and differ by word and icon; Closed takes the done colour. Colour is
 * never the only signal (WCAG 1.4.1): each tag carries its icon and its word.
 */
const LOOK: Readonly<Record<IssueStatus, StatusLook>> = {
  OPEN: { icon: 'alert', surface: 'border-nosub bg-nosub-tint text-fg' },
  REOPENED: { icon: 'history', surface: 'border-nosub bg-nosub-tint text-fg' },
  CLOSED: { icon: 'check-circle', surface: toneStyles.approved.surface },
};

/** The status of an issue as a coloured tag (D57). */
export function IssueStatusTag({ status }: { status: IssueStatus }) {
  const look = LOOK[status];
  return (
    <span
      data-issue-status={status}
      className={cx(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium',
        look.surface,
      )}
    >
      <Icon name={look.icon} size={16} className="shrink-0" />
      <span className="truncate">{ISSUE_STATUS_LABELS[status]}</span>
    </span>
  );
}
