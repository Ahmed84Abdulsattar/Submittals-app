'use client';

import { useState } from 'react';
import type { SubcontractorMerge } from '@innovo/contracts';
import { Button, Drawer, Skeleton, formatDate } from '@innovo/ui';
import { useFirstRows } from '@/shared/lists';
import { useCan } from '@/shared/session';
import { useMerges } from '../../hooks/use-merges';
import { mergeMessages as text } from '../../messages-merge';
import { MergeDialog } from './merge-dialog';
import { UndoDialog } from './undo-dialog';

function MergeRow({ merge, onUndo }: { merge: SubcontractorMerge; onUndo: () => void }) {
  const { from, into, reason, mergedBy, mergedAt } = merge;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-hair py-3 last:border-b-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="m-0 text-sm wrap-anywhere">
          <span className="font-medium">{from.name}</span> <span className="text-fg-muted">{text.countsAs}</span> <span className="font-medium">{into.name}</span>
        </p>
        <p className="m-0 text-xs text-fg-muted wrap-anywhere">
          {reason} · {text.byline(mergedBy.name, formatDate(mergedAt))}
        </p>
      </div>
      <Button size="sm" variant="secondary" aria-label={text.undoLabel(from.name, into.name)} onClick={onUndo}>
        {text.undo}
      </Button>
    </li>
  );
}

interface MergeListProps {
  onUndo: (merge: SubcontractorMerge) => void;
}

/** Every merge in force: the first ten, then "Show all". */
function Merges({ merges, onUndo }: MergeListProps & { merges: readonly SubcontractorMerge[] }) {
  const { shown, toggle } = useFirstRows(merges);
  return (
    <>
      <ul aria-label={text.list} className="m-0 list-none p-0">
        {shown.map((merge) => (
          <MergeRow key={merge.id} merge={merge} onUndo={() => onUndo(merge)} />
        ))}
      </ul>
      {toggle}
    </>
  );
}

function MergeList({ onUndo }: MergeListProps) {
  const merges = useMerges(true);
  if (merges.isPending) {
    return (
      <div role="status" aria-label={text.loading}>
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (merges.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        {text.loadFailed}
        <Button size="sm" variant="secondary" onClick={() => void merges.refetch()}>
          {text.retry}
        </Button>
      </div>
    );
  }
  if (merges.data.items.length === 0) return <p className="m-0 text-sm text-fg-muted">{text.none}</p>;
  return <Merges merges={merges.data.items} onUndo={onUndo} />;
}

/**
 * A header action of the Subcontractors page, admins only: "Merged names" opens a drawer with the merges in force, a
 * new one and undo. An admin tool, so it is not on the page itself; nothing is asked until it is opened.
 */
export function MergedNames() {
  const canMerge = useCan('subcontractors:merge');
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<'new' | SubcontractorMerge | null>(null);
  if (!canMerge) return null;
  const close = () => setDialog(null);
  return (
    <>
      <Button variant="secondary" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {text.title}
      </Button>
      <Drawer open={open} onClose={() => setOpen(false)} title={text.title} description={text.intro} size="lg">
        {open && (
          <div className="flex flex-col items-start gap-4">
            <Button variant="secondary" onClick={() => setDialog('new')}>
              {text.open}
            </Button>
            <div className="w-full">
              <MergeList onUndo={setDialog} />
            </div>
          </div>
        )}
      </Drawer>
      {dialog === 'new' && <MergeDialog onClose={close} />}
      {dialog !== null && dialog !== 'new' && <UndoDialog merge={dialog} onClose={close} />}
    </>
  );
}

/** On a subcontractor's page, admins only: merge this name into another one. */
export function MergeThisName({ subcontractorKey }: { subcontractorKey: string }) {
  const canMerge = useCan('subcontractors:merge');
  const [open, setOpen] = useState(false);
  if (!canMerge) return null;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {text.openFor}
      </Button>
      {open && <MergeDialog initial={subcontractorKey} onClose={() => setOpen(false)} />}
    </>
  );
}
