'use client';

import Link from 'next/link';
import type { SyncRun } from '@innovo/contracts';
import { Button, Icon, Spinner, linkClass } from '@innovo/ui';
import { ProjectMembers } from './project-members';
import { useSyncRun } from '../hooks/use-sync';
import { flowMessages } from '../flow-messages';
import { fileHref } from '@/shared/navigation';
import { useCan } from '@/shared/session';
import { reachable, refusalOfRun, type FixTarget } from '../lib/refusal';
import { refusalMessages } from '../refusal-messages';
import { RefusalCard } from './refusal-card';

const m = flowMessages.done;

/** Where the result leads to. */
export type ImportedPath = '/submittals' | '/' | '/updates';

interface ImportDoneProps {
  accepted: SyncRun;
  /** Project Code and name as imported, for the sentence. */
  projectLabel: string;
  /** Opens a screen of the project the import went to. */
  onOpen: (projectId: string, path: ImportedPath) => void;
  onAnother: () => void;
  /** The file was rejected for a reason the panel can fix: back to the summary with that editor open. */
  onChange: (fix: FixTarget) => void;
  /** False for a current-template file: its project comes from cell C4 and cannot be changed in the panel. */
  canChangeProject: boolean;
}

/** Read, but held: who has to decide it, why, and for an administrator the way to the decision. */
function Held({ run }: { run: SyncRun }) {
  const isAdmin = useCan('sync:manage');
  return (
    <>
      <p className="font-medium">{isAdmin ? m.held.admin : m.held.others}</p>
      {run.holds.map((h) => (
        <p key={h.code} className="text-fg-muted">
          {h.message}
        </p>
      ))}
      {isAdmin && (
        <Link href={fileHref(run.fileId)} className={linkClass}>
          {m.held.open}
        </Link>
      )}
    </>
  );
}

function Outcome({ run, projectLabel }: { run: SyncRun; projectLabel: string }) {
  if (run.status === 'RUNNING') {
    return (
      <p className="flex items-center gap-2">
        <Spinner size={16} label="" />
        {m.running}
      </p>
    );
  }
  if (run.status === 'NEEDS_CONFIRMATION') return <Held run={run} />;
  // `counts.rows` is every row read (MEP and skipped rows included). A first file: the rows it brought. A new version of
  // a log already there: only what changed since the previous file (new, changed, removed), never the total.
  const { new: added, changed, unchanged, removed, mepExcluded, skipped, skippedByReason } = run.counts;
  const update = changed + unchanged + removed > 0;
  const left = [update && unchanged > 0 ? m.unchanged(unchanged) : '', m.left(mepExcluded, Math.max(0, skipped - (skippedByReason.MEP_EXCLUDED ?? 0)))]
    .filter(Boolean)
    .join(' · ');
  const headline = update
    ? m.updated(projectLabel, { added, changed, removed })
    : added > 0
      ? m.imported(added, projectLabel)
      : m.importedPlain(projectLabel);
  return (
    <>
      <p className="font-medium">{headline}</p>
      {left && <p className="text-fg-muted">{left}.</p>}
      {run.createdProject && <p className="text-fg-muted">{m.projectCreated(projectLabel)}</p>}
    </>
  );
}

/** The way on: Open register (primary), Open dashboard and What changed (secondary), Upload another file (tertiary); the × closes. */
function NextSteps({ projectId, ok, onOpen, onAnother }: { projectId: string; ok: boolean } & Pick<ImportDoneProps, 'onOpen' | 'onAnother'>) {
  return (
    <div className="flex flex-wrap gap-2">
      {ok && projectId !== '' && (
        <>
          <Button icon="register" onClick={() => onOpen(projectId, '/submittals')}>
            {m.register}
          </Button>
          <Button variant="secondary" icon="dashboard" onClick={() => onOpen(projectId, '/')}>
            {m.dashboard}
          </Button>
          <Button variant="secondary" icon="history" onClick={() => onOpen(projectId, '/updates')}>
            {m.updates}
          </Button>
        </>
      )}
      <Button variant="tertiary" icon="import" onClick={onAnother}>
        {m.another}
      </Button>
    </div>
  );
}

/**
 * The result (v4 §14.3): the Modal cross-fades the manifest into it and a check draws (stroke 280 ms) beside what was
 * imported. Reduced motion: shown at once.
 */
export function ImportDone({ accepted, projectLabel, onOpen, onAnother, onChange, canChangeProject }: ImportDoneProps) {
  const projectId = accepted.projectId ?? '';
  const polled = useSyncRun(projectId, accepted.id);
  const run = polled.data ?? accepted;
  const canManageUsers = useCan('users:manage');
  const title = run.status === 'NEEDS_CONFIRMATION' ? m.held.title : m.title;
  const ok = run.status === 'SUCCEEDED' || run.status === 'SUCCEEDED_WITH_WARNINGS';
  const refusal = refusalOfRun(run);
  if (refusal) return <RefusalCard refusal={reachable(refusal, canChangeProject)} title={refusalMessages.importTitle} onAnother={onAnother} onChange={onChange} />;
  return (
    <section aria-label={title} className="space-y-5">
      <div role="status" aria-live="polite" className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full border border-hair bg-tint">
          <Icon name={run.status === 'NEEDS_CONFIRMATION' ? 'history' : 'check'} size={24} className={ok ? 'check-draw' : undefined} />
        </span>
        <div className="min-w-0 space-y-1 text-sm">
          <h3 className="text-base font-semibold">{title}</h3>
          <Outcome run={run} projectLabel={projectLabel} />
        </div>
      </div>
      {ok && run.createdProject && projectId !== '' && canManageUsers && <ProjectMembers projectId={projectId} />}
      <NextSteps projectId={projectId} ok={ok} onOpen={onOpen} onAnother={onAnother} />
    </section>
  );
}
