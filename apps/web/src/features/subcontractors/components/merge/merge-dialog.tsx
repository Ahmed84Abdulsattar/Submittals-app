'use client';

import { useId, useState, type FormEvent } from 'react';
import { CreateSubcontractorMergeSchema, MAX_MERGE_REASON } from '@innovo/contracts';
import { Button, Combobox, Modal, Textarea, useToast } from '@innovo/ui';
import { refusalOf, useMergeNames, useSubcontractorNames } from '../../hooks/use-merges';
import { mergeMessages } from '../../messages-merge';

const text = mergeMessages.form;

interface MergeDialogProps {
  /** Key of the subcontractor already chosen as the name to merge (their page), else ''. */
  initial?: string;
  onClose: () => void;
}

/** The two names and the reason; nothing is sent before all three are there. */
function useMergeForm({ initial = '', onClose }: MergeDialogProps) {
  const toast = useToast();
  const names = useSubcontractorNames();
  const merge = useMergeNames();
  const [from, setFrom] = useState(initial);
  const [into, setInto] = useState('');
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const options = names.data ?? [];
  const nameOf = (key: string) => options.find((o) => o.value === key)?.label ?? '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const input = CreateSubcontractorMergeSchema.safeParse({ from: nameOf(from), into: nameOf(into), reason });
    if (!input.success || merge.isPending) return;
    merge.mutate(input.data, {
      onSuccess: () => {
        toast.show({ tone: 'success', title: text.done(input.data.from, input.data.into) });
        onClose();
      },
    });
  };
  const missing = { names: tried && (from === '' || into === ''), reason: tried && reason.trim() === '' };
  return { options, loading: names.isPending, loadFailed: names.isError, from, setFrom, into, setInto, reason, setReason, nameOf, missing, submit, merge };
}

type Form = ReturnType<typeof useMergeForm>;

function NameFields({ form }: { form: Form }) {
  const shared = {
    placeholder: form.loading ? text.loadingNames : text.placeholder,
    noMatch: text.noMatch,
    countLabel: text.results,
    disabled: form.loading || form.merge.isPending,
  };
  const without = (key: string) => form.options.filter((o) => key === '' || o.value !== key);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Combobox {...shared} label={text.from} options={without(form.into)} value={form.from} onChange={form.setFrom} required />
      <Combobox {...shared} label={text.into} options={without(form.from)} value={form.into} onChange={form.setInto} required />
    </div>
  );
}

/** What went wrong, in one place, read out when it appears. */
function problemOf({ missing, loadFailed, merge }: Form): string | null {
  if (loadFailed) return mergeMessages.loadFailed;
  if (missing.names) return text.chooseBoth;
  return merge.isError ? refusalOf(merge.error, text.failed) : null;
}

/** Merge two names of one subcontractor (admins): which name counts as which, what will change, and why. */
export function MergeDialog(props: MergeDialogProps) {
  const formId = useId();
  const form = useMergeForm(props);
  const problem = problemOf(form);
  const saving = form.merge.isPending;
  const footer = (
    <>
      <Button variant="secondary" onClick={props.onClose} disabled={saving}>
        {text.cancel}
      </Button>
      <Button type="submit" form={formId} loading={saving} disabled={form.loading}>
        {text.confirm}
      </Button>
    </>
  );
  return (
    <Modal open busy={saving} onClose={props.onClose} title={text.title} description={text.stays} footer={footer}>
      <form id={formId} noValidate onSubmit={form.submit} className="flex flex-col gap-4">
        <NameFields form={form} />
        {form.from !== '' && form.into !== '' && <p className="m-0 text-sm">{text.effect(form.nameOf(form.from), form.nameOf(form.into))}</p>}
        <Textarea
          label={text.reason}
          hint={text.reasonHint}
          value={form.reason}
          rows={2}
          maxLength={MAX_MERGE_REASON}
          error={form.missing.reason ? text.reasonRequired : undefined}
          disabled={saving}
          required
          onChange={(e) => form.setReason(e.target.value)}
        />
        {problem !== null && (
          <p role="alert" className="m-0 text-sm font-medium">
            {problem}
          </p>
        )}
      </form>
    </Modal>
  );
}
