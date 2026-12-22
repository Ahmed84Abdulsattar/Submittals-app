'use client';

import { useState } from 'react';
import { SaveMonthReportSchema, type MonthReport } from '@innovo/contracts';
import { Button, Input, Modal, formatMonth, useToast } from '@innovo/ui';
import { monthEndMessages } from './messages';
import { NoteFields } from './note-fields';
import { useEditClosedReport } from './use-month-report';

const m = monthEndMessages.report;

/** The edited text and its reason; `problem` is the API's own rule on the reason. */
function useEdit(report: MonthReport, onDone: () => void) {
  const toast = useToast();
  const [text, setText] = useState(report.text);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const save = useEditClosedReport(report.project.id, report.month);
  const problem = SaveMonthReportSchema.shape.reason.unwrap().safeParse(reason).error?.issues[0]?.message;
  const saved = () => {
    toast.show({ title: m.savedToast, tone: 'success' });
    onDone();
  };
  const submit = () => {
    setTouched(true);
    if (problem === undefined) save.mutate({ text, reason }, { onSuccess: saved });
  };
  return { text, setText, reason, setReason, problem: touched ? problem : undefined, submit, save };
}

/** Changing the notes of a closed month: the same three boxes plus the reason that is kept with the new version. */
export function EditNotes({ report, onDone }: { report: MonthReport; onDone: () => void }) {
  const { text, setText, reason, setReason, problem, submit, save } = useEdit(report, onDone);
  const footer = (
    <>
      <Button variant="secondary" disabled={save.isPending} onClick={onDone}>
        {m.cancel}
      </Button>
      <Button loading={save.isPending} onClick={submit}>
        {m.save}
      </Button>
    </>
  );
  return (
    <Modal open busy={save.isPending} onClose={onDone} title={m.editTitle(formatMonth(report.month))} description={m.editDescription} footer={footer}>
      <div className="space-y-4">
        <NoteFields text={text} disabled={save.isPending} onChange={setText} />
        <Input
          label={m.reasonLabel}
          hint={m.reasonHint}
          required
          disabled={save.isPending}
          value={reason}
          error={problem}
          onChange={(e) => setReason(e.target.value)}
        />
        {save.error && (
          <p role="alert" className="text-sm">
            {m.failed} {save.error.message}
          </p>
        )}
      </div>
    </Modal>
  );
}
