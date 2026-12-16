import { LESSON_STATUS_LABELS, type LessonStatus } from '@innovo/contracts';
import { Icon, cx, toneStyles, type IconName } from '@innovo/ui';
import { lessonsMessages as m } from '../messages';

interface Look {
  readonly icon: IconName;
  readonly surface: string;
}

const LOOK: Readonly<Record<LessonStatus, Look>> = {
  DRAFT: { icon: 'pencil', surface: 'border-nosub bg-nosub-tint text-fg' },
  IN_REVIEW: { icon: 'clock', surface: toneStyles.underReview.surface },
  CHANGES_REQUESTED: { icon: 'revise', surface: toneStyles.rejected.surface },
  APPROVED: { icon: 'check-circle', surface: toneStyles.approved.surface },
};

function Pill({ look, children }: { look: Look; children: string }) {
  return (
    <span
      className={cx(
        'inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium',
        look.surface,
      )}
    >
      <Icon name={look.icon} size={16} className="shrink-0" />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Where a lesson or a proposed change stands in the review: icon and word, never colour alone (WCAG 1.4.1). */
export function LessonStatusTag({ status }: { status: LessonStatus }) {
  return <Pill look={LOOK[status]}>{LESSON_STATUS_LABELS[status]}</Pill>;
}

/** An approved lesson with a proposed change: shown to everyone, so nobody is surprised when the text changes. */
export function ChangePendingTag() {
  return <Pill look={{ icon: 'history', surface: toneStyles.underReview.surface }}>{m.change.pending}</Pill>;
}
