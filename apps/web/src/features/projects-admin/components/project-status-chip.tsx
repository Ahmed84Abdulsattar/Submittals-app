import type { ProjectStatus } from '@innovo/contracts';
import { Badge, Tooltip, type StatusDescriptor } from '@innovo/ui';
import { projectStatusHints, projectStatusNames } from '../messages';

const tones: Record<ProjectStatus, StatusDescriptor['tone']> = {
  ACTIVE: 'approved',
  PENDING: 'underReview',
  ARCHIVED: 'terminated',
};

/** Active, Pending or Archived with a one-line tooltip. */
export function ProjectStatusChip({ status }: { status: ProjectStatus }) {
  return (
    <Tooltip content={projectStatusHints[status]}>
      <button type="button" className="ui-focus cursor-pointer rounded-full">
        <Badge display="label" status={{ code: status, label: projectStatusNames[status], tone: tones[status] }} />
      </button>
    </Tooltip>
  );
}
