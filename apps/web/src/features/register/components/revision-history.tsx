import type { Project } from '@innovo/contracts';
import { ErrorState } from '@innovo/ui';
import { useRevisions } from '../hooks/use-submittals';
import { ribbonItems } from '../lib/ribbon';
import { registerMessages } from '../messages';
import { RevisionRibbon, VerticalRibbon } from './revision-ribbon';
import { busyMessageOf } from '@/shared/api';
import { PanelSkeleton } from './panel-skeleton';

const text = registerMessages.history;

interface RevisionHistoryProps {
  project: Project;
  submittalId: string;
  onSelect: (revisionId: string) => void;
}

/** Every revision of the reference (L, S, X and retired legacy rows), oldest first, as a vertical ribbon. */
export function RevisionHistory({ project, submittalId, onSelect }: RevisionHistoryProps) {
  const { data, isPending, isError, error, refetch } = useRevisions(project.id, submittalId);
  if (isPending) return <PanelSkeleton label={text.loading} />;
  if (isError) {
    return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error) ?? text.loadFailedMessage} onRetry={() => void refetch()} />;
  }
  return (
    <div role="region" aria-label={text.label} className="flex flex-col gap-3">
      <p className="m-0 text-sm text-fg-muted">{text.hint}</p>
      <VerticalRibbon items={ribbonItems(project, data.items)} currentId={submittalId} onSelect={onSelect} label={text.label} />
    </div>
  );
}

/** The inline ribbon under a register row (opened with its revisions tag or `→`): one line, every revision. */
export function RowRevisions({ project, submittalId, onSelect, submittalRef }: RevisionHistoryProps & { submittalRef: string }) {
  const { data, isPending, isError } = useRevisions(project.id, submittalId);
  if (isPending) return <PanelSkeleton label={text.loading} lines={1} />;
  if (isError) return <p className="m-0 text-sm text-fg-muted">{text.loadFailedTitle}</p>;
  return (
    <div role="region" aria-label={registerMessages.columns.revisionsOf(submittalRef)}>
      <RevisionRibbon items={ribbonItems(project, data.items)} onSelect={onSelect} label={registerMessages.columns.revisionsOf(submittalRef)} />
    </div>
  );
}
