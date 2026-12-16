'use client';

import { useState } from 'react';
import { CloseBaselineSchema, type MonthAwaitingClose } from '@innovo/contracts';
import { Button, Input, Modal, Select, useToast } from '@innovo/ui';
import { logTypeLabel } from '@/shared/filters';
import { formatMonth } from '@/shared/kpi';
import { monthEndMessages } from './messages';
import { useCloseOlder } from './use-month-report';

const m = monthEndMessages.older;

/** Old months: they have no automatic closing day. The month that just ended has its own draft to confirm. */
export const olderMonths = (items: readonly MonthAwaitingClose[]): MonthAwaitingClose[] => items.filter((i) => i.autoFreezeOn === null);

/** The months the button will close, so nobody is surprised; oldest first, as they are closed. */
function Preview({ months }: { months: readonly MonthAwaitingClose[] }) {
  return (
    <section aria-label={m.preview} className="space-y-2">
      <p className="text-sm font-medium">{m.count(months.length)}</p>
      <ul className="m-0 list-none space-y-1 rounded-lg border border-hair p-3 text-sm">
        {months.map(({ month, logTypes }) => (
          <li key={month} className="flex flex-wrap justify-between gap-x-4">
            <span>{formatMonth(month)}</span>
            <span className="text-fg-muted">{logTypes.map(logTypeLabel).join(', ')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Project, last month and reason; newest month first in `items`, so the first one is the widest choice. */
function useOlderForm(items: readonly MonthAwaitingClose[], startWith: string, onDone: () => void) {
  const toast = useToast();
  const [projectId, setProjectId] = useState(startWith);
  const [chosen, setChosen] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const close = useCloseOlder(projectId);
  const own = items.filter((i) => i.project.id === projectId);
  const upTo = chosen ?? own[0]?.month ?? '';
  const problem = CloseBaselineSchema.shape.reason.safeParse(reason).error?.issues[0]?.message;
  const submit = () => {
    setTouched(true);
    if (problem !== undefined) return;
    const closed = ({ months }: { months: readonly string[] }) => {
      toast.show({ title: m.toast(own[0]?.project.code ?? '', months.length), tone: 'success' });
      onDone();
    };
    close.mutate({ upTo, reason }, { onSuccess: closed });
  };
  const pickProject = (id: string) => {
    setProjectId(id);
    setChosen(null);
  };
  const months = own.filter((i) => i.month <= upTo).reverse();
  return { projectId, pickProject, own, upTo, setChosen, reason, setReason, problem: touched ? problem : undefined, months, submit, close };
}

interface DialogProps {
  items: readonly MonthAwaitingClose[];
  startWith: string;
  onDone: () => void;
}

function CloseOlderDialog({ items, startWith, onDone }: DialogProps) {
  const form = useOlderForm(items, startWith, onDone);
  const projects = [...new Map(items.map((i) => [i.project.id, i.project])).values()].sort((a, b) => a.code.localeCompare(b.code));
  const footer = (
    <>
      <Button variant="secondary" onClick={onDone}>
        {m.cancel}
      </Button>
      <Button icon="lock" loading={form.close.isPending} onClick={form.submit}>
        {m.confirm(form.months.length)}
      </Button>
    </>
  );
  return (
    <Modal open onClose={onDone} title={m.title} description={m.description} footer={footer}>
      <div className="space-y-4">
        <Select
          label={m.project}
          options={projects.map((p) => ({ value: p.id, label: `${p.code} · ${p.name}` }))}
          value={form.projectId}
          onChange={(e) => form.pickProject(e.target.value)}
        />
        <Select
          label={m.upTo}
          options={form.own.map(({ month }) => ({ value: month, label: formatMonth(month) }))}
          value={form.upTo}
          onChange={(e) => form.setChosen(e.target.value)}
        />
        <Preview months={form.months} />
        <Input label={m.reason} hint={m.reasonHint} required value={form.reason} error={form.problem} onChange={(e) => form.setReason(e.target.value)} />
        {form.close.error && (
          <p role="alert" className="text-sm">
            {m.failed} {form.close.error.message}
          </p>
        )}
      </div>
    </Modal>
  );
}

/** "Close old months together": only when a project has more than one old month waiting. */
export function CloseOlder({ items, projectId }: { items: readonly MonthAwaitingClose[]; projectId: string }) {
  const [open, setOpen] = useState(false);
  const older = olderMonths(items);
  const several = older.filter((i) => older.filter((o) => o.project.id === i.project.id).length > 1);
  const startWith = several.find((i) => i.project.id === projectId) ?? several[0];
  if (startWith === undefined) return null;
  return (
    <>
      <Button variant="secondary" size="sm" icon="lock" onClick={() => setOpen(true)}>
        {m.button}
      </Button>
      {open && <CloseOlderDialog items={several} startWith={startWith.project.id} onDone={() => setOpen(false)} />}
    </>
  );
}
