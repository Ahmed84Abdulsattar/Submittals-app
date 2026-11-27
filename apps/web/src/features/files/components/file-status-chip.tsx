import type { FileStatus } from '@innovo/contracts';
import { Badge, Tooltip, type StatusDescriptor } from '@innovo/ui';
import { statusHints, statusNames } from '../messages';

const tones: Record<FileStatus, StatusDescriptor['tone']> = {
  IN_USE: 'approved',
  WAITING: 'underReview',
  REPLACED: 'information',
  UNDONE: 'terminated',
  REFUSED: 'rejected',
};

/** The plain status of a file with a one-line tooltip (hover or keyboard focus). */
export function FileStatusChip({ status }: { status: FileStatus }) {
  return (
    <Tooltip content={statusHints[status]}>
      <button type="button" data-file-status className="ui-focus cursor-pointer rounded-full">
        <Badge display="label" status={{ code: status, label: statusNames[status], tone: tones[status] }} />
      </button>
    </Tooltip>
  );
}
