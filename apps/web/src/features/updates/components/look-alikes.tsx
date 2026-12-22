'use client';

import { useId, useState, type FormEvent } from 'react';
import { MAX_MERGE_REASON, type LookAlike } from '@innovo/contracts';
import { UPDATE_PAGE_SIZE } from '@innovo/domain';
import { Button, Card, Modal, Pagination, Textarea, useToast } from '@innovo/ui';
import { ApiError } from '@/shared/api';
import { useCan } from '@/shared/session';
import { useCountAsOne } from '../hooks/use-updates';
import { updatesMessages } from '../messages';

const text = updatesMessages.alike;

/** The reason goes to the audit log; a refusal of the server is shown under the field. */
function useCountAsOneForm(pair: LookAlike, onClose: () => void) {
  const toast = useToast();
  const merge = useCountAsOne();
  const [reason, setReason] = useState<string>(text.reasonDefault);
  const [error, setError] = useState<string>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim() === '') return setError(text.reasonRequired);
    setError(undefined);
    merge.mutate(
      { from: pair.name, into: pair.like, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.show({ tone: 'success', title: text.done(pair.name, pair.like) });
          onClose();
        },
        onError: (problem) => setError(problem instanceof ApiError && problem.status < 500 ? problem.reason.message : text.failed),
      },
    );
  };
  return { reason, setReason, error, submit, saving: merge.isPending };
}

/** Two names as one (admins): what will happen, and why. */
function CountAsOneDialog({ pair, onClose }: { pair: LookAlike; onClose: () => void }) {
  const formId = useId();
  const { reason, setReason, error, submit, saving } = useCountAsOneForm(pair, onClose);
  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={saving}>
        {text.cancel}
      </Button>
      <Button type="submit" form={formId} loading={saving}>
        {text.confirm}
      </Button>
    </>
  );
  return (
    <Modal open busy={saving} onClose={onClose} title={text.dialogTitle} description={text.dialogText(pair.name, pair.like)} footer={footer}>
      <form id={formId} noValidate onSubmit={submit}>
        <Textarea label={text.reason} value={reason} rows={2} maxLength={MAX_MERGE_REASON} error={error} disabled={saving} required onChange={(e) => setReason(e.target.value)} />
      </form>
    </Modal>
  );
}

const Name = ({ name, rows }: { name: string; rows: number }) => (
  <>
    <span className="font-semibold">{name}</span> <span className="text-fg-muted">({text.rows(rows)})</span>
  </>
);

interface LookAlikesProps {
  pairs: readonly LookAlike[];
  page: number;
  onPage: (page: number) => void;
}

/** Names that are probably one subcontractor. Only a proposal: nothing is joined until an administrator says so. */
export function LookAlikes({ pairs, page: asked, onPage }: LookAlikesProps) {
  const canMerge = useCan('subcontractors:merge');
  const [chosen, setChosen] = useState<LookAlike | null>(null);
  // Joining two names takes a pair off the list: the last page may be gone.
  const page = Math.min(asked, Math.ceil(pairs.length / UPDATE_PAGE_SIZE));
  const shown = pairs.slice((page - 1) * UPDATE_PAGE_SIZE, page * UPDATE_PAGE_SIZE);
  return (
    <Card title={text.title} description={text.intro}>
      <ul aria-label={text.title} className="divide-y divide-hair">
        {shown.map((pair) => (
          <li key={`${pair.name}|${pair.like}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <p className="min-w-0 text-sm wrap-anywhere">
              <Name name={pair.name} rows={pair.rows} /> / <Name name={pair.like} rows={pair.likeRows} />
            </p>
            {canMerge && (
              <Button size="sm" variant="secondary" aria-label={text.mergeFor(pair.name, pair.like)} onClick={() => setChosen(pair)}>
                {text.merge}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {pairs.length > UPDATE_PAGE_SIZE && <Pagination page={page} pageSize={UPDATE_PAGE_SIZE} total={pairs.length} onPageChange={onPage} />}
      {chosen !== null && <CountAsOneDialog pair={chosen} onClose={() => setChosen(null)} />}
    </Card>
  );
}
