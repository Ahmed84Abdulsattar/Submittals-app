import type { Project, Submittal } from '@innovo/contracts';
import { statusDescriptor } from '@/shared/project';

/** One revision on the ribbon: its status letter, how long it was with the consultant, and whether it is the latest. */
export interface RibbonItem {
  id: string;
  rev: number;
  /** Status letter ("C", "UR"); "-" when the row has no status. */
  code: string;
  /** Long name of the status from the project's code list. */
  label: string;
  /** Days under review from the API (packages/domain); null when not submitted. */
  days: number | null;
  latest: boolean;
  submitted: string | null;
  returned: string | null;
  /** The consultant's response reference (Material log only). */
  responseRef: string | null;
  submittal: Submittal;
}

/** The revisions of one Ref, oldest first, as ribbon items. Nothing is calculated here: values are the API's. */
export function ribbonItems(project: Project, revisions: readonly Submittal[]): RibbonItem[] {
  return revisions.map((r) => {
    const status = statusDescriptor(project, r.status);
    return {
      id: r.id,
      rev: r.rev,
      code: status.code,
      label: status.label,
      days: r.daysUnderReview,
      latest: r.revisionState === 'L',
      submitted: r.dateSubmitted,
      returned: r.dateReturned,
      responseRef: r.logType === 'MS' ? r.consultantResponseRef : null,
      submittal: r,
    };
  });
}
