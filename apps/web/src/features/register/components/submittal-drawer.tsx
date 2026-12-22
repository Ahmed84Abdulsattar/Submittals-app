import type { Project, Submittal } from '@innovo/contracts';
import { Drawer, ErrorState } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { useRegisterAccess } from '../hooks/use-access';
import { drawerNav, useDrawerKeys } from '../hooks/use-drawer-nav';
import { useSubmittal } from '../hooks/use-submittals';
import { registerMessages } from '../messages';
import { DrawerHead } from './drawer-head';
import { SubmittalDetails } from './submittal-details';
import { PanelSkeleton } from './panel-skeleton';

const text = registerMessages.drawer;

interface SubmittalDrawerProps {
  project: Project;
  /** Id of the open submittal; null keeps the drawer closed. */
  submittalId: string | null;
  /** The rows of the register page: previous / next, and the row shown at once while the full record loads. */
  rows: readonly Submittal[];
  onOpen: (submittalId: string) => void;
  onClose: () => void;
}

function useOpenSubmittal({ project, submittalId, rows }: SubmittalDrawerProps) {
  const row = rows.find((r) => r.id === submittalId);
  return useSubmittal(project.id, submittalId, row);
}

function DrawerContent(props: SubmittalDrawerProps) {
  const { project, submittalId, rows, onOpen, onClose } = props;
  const { data, isPending, error, refetch } = useOpenSubmittal(props);
  const access = useRegisterAccess();
  const nav = drawerNav(rows.map((r) => r.id), submittalId);
  const anchor = useDrawerKeys(submittalId !== null, nav, onOpen);
  if (submittalId === null) return null;
  if (isPending) return <PanelSkeleton label={text.loading} />;
  if (error) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <ErrorState
        title={missing ? text.notFoundTitle : text.loadFailedTitle}
        message={missing ? text.notFoundMessage : text.loadFailedMessage}
        onRetry={missing ? onClose : () => void refetch()}
        retryLabel={missing ? text.close : text.tryAgain}
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <DrawerHead project={project} submittal={data} nav={nav} onOpen={onOpen} anchor={anchor} />
      <SubmittalDetails project={project} submittal={data} access={access} onOpen={onOpen} />
    </div>
  );
}

/**
 * Side panel with one submittal (560 px): the Ref as the title, status and revision, previous / next (`[` `]`, `↑`
 * `↓`), then the review track, grouped fields, revisions, corrections, comments and attachments. Esc closes it.
 * Excel is the master record.
 */
export function SubmittalDrawer(props: SubmittalDrawerProps) {
  const { submittalId, onClose } = props;
  const { data } = useOpenSubmittal(props);
  return (
    <Drawer open={submittalId !== null} onClose={onClose} size="lg" title={data ? data.submittalRef : text.fallbackTitle}>
      <DrawerContent {...props} />
    </Drawer>
  );
}
