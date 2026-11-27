import { EmptyState } from '@innovo/ui';
import { projectMessages } from './messages';

/** Temporary body of a screen that F3 rebuilds for the unified templates (bridge of step F2). */
export function RebuildingNotice() {
  return (
    <EmptyState
      title={projectMessages.rebuildingTitle}
      description={projectMessages.rebuildingDescription}
      graphic={false}
    />
  );
}
