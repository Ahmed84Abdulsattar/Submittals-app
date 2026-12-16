import { IDEA_STATUS_LABELS, type IdeaStatus } from '@innovo/contracts';
import { Tag, type IconName, type StatusTone } from '@innovo/ui';

/** Colour is never the only signal (WCAG 1.4.1): each tag carries its icon and its word. */
const LOOK: Readonly<Record<IdeaStatus, { tone: StatusTone; icon: IconName }>> = {
  NEW: { tone: 'information', icon: 'dot' },
  UNDER_REVIEW: { tone: 'underReview', icon: 'clock' },
  ACCEPTED: { tone: 'approved', icon: 'check' },
  DONE: { tone: 'approved', icon: 'check-circle' },
  REJECTED: { tone: 'rejected', icon: 'x' },
};

/** The status of an idea as a tag with its word. */
export function IdeaStatusTag({ status }: { status: IdeaStatus }) {
  const { tone, icon } = LOOK[status];
  return (
    <Tag tone={tone} icon={icon}>
      {IDEA_STATUS_LABELS[status]}
    </Tag>
  );
}
