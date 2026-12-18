import type { StatusDescriptor, StatusTone } from '@innovo/ui';
import type { Project, Status, StatusGroup } from '@innovo/contracts';
import { projectMessages } from './messages';

/** The three review buckets the status-split charts show (A+B, C+D, UR). */
export type ReviewBucket = Extract<StatusGroup, 'APPROVED' | 'REJECTED' | 'UNDER_REVIEW'>;

/** Neutral wording of a review bucket. */
export function categoryLabel(category: ReviewBucket): string {
  return projectMessages.categoryFallback[category];
}

const toneByGroup: Record<StatusGroup, StatusTone> = {
  APPROVED: 'approved',
  REJECTED: 'rejected',
  UNDER_REVIEW: 'underReview',
  NOT_SUBMITTED: 'notSubmitted',
  OTHER: 'information',
};

/** Badge descriptor for a row status, built from the project's status code list. */
export function statusDescriptor(project: Project | undefined, status: Status | null): StatusDescriptor {
  if (status === null) return { code: '-', label: projectMessages.noStatus, tone: 'neutral' };
  const found = project?.settings.statusCodes.find((s) => s.code === status);
  if (!found) return { code: status, label: status, tone: 'neutral' };
  return { code: found.code, label: found.description, tone: toneByGroup[found.category] };
}
