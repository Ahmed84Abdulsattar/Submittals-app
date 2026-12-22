'use client';

import { Button, Card, formatDate, formatMonth, useToast } from '@innovo/ui';
import type { MonthReport } from '@innovo/contracts';
import { lastConfirmDayOf, monthOf } from '@innovo/domain';
import { monthEndMessages as m } from './messages';
import { NoteFields } from './note-fields';
import { Checklist, DraftFigures, IssueLines } from './report-parts';
import { useConfirmMonth, useDraftText } from './use-month-report';
import { isLate } from './waiting-months';
import { useToday } from '@/shared/session';

type Draft = ReturnType<typeof useDraftText>;

function saveState({ saving, saved }: Draft): string {
  if (saving) return m.text.saving;
  return saved ? m.text.saved : m.text.autosave;
}

/** The three optional parts an admin writes, saved as they go. */
function Notes({ draft }: { draft: Draft }) {
  const { text, setText, flush, failed } = draft;
  return (
    <Card title={m.text.heading} headingLevel={3} description={m.text.description} lift={false}>
      <div className="space-y-4">
        <NoteFields text={text} onChange={setText} onLeave={() => void flush().catch(() => undefined)} />
        <p role={failed ? 'alert' : 'status'} className="text-xs text-fg-muted">
          {failed ? m.text.failed : saveState(draft)}
        </p>
      </div>
    </Card>
  );
}

interface ConfirmProps {
  month: string;
  warnings: number;
  pending: boolean;
  error: string | null;
  onConfirm: () => void;
}

/** One click, nothing to fill in: what it does and what is still open stand next to the button. */
function ConfirmBar({ month, warnings, pending, error, onConfirm }: ConfirmProps) {
  return (
    <Card lift={false}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 max-w-prose space-y-1 text-sm">
          <p className="font-medium">{warnings > 0 ? m.confirm.warnings(warnings) : m.confirm.ready}</p>
          <p className="text-fg-muted">{m.confirm.hint}</p>
          {error !== null && (
            <p role="alert">
              {m.confirm.failed} {error}
            </p>
          )}
        </div>
        <Button icon="lock" loading={pending} onClick={onConfirm}>
          {m.confirm.button(formatMonth(month))}
        </Button>
      </div>
    </Card>
  );
}

/** What happens to this draft if nobody does anything. */
function draftNote({ autoFreezeOn, logs, month }: MonthReport, today: string): string {
  if (month > monthOf(today)) return m.draft.future;
  if (logs.length === 0) return m.draft.noLogs;
  if (logs.every((l) => l.tiles === null)) return m.draft.running;
  if (autoFreezeOn === null) return m.draft.manual;
  return isLate(autoFreezeOn, today) ? m.draft.late : m.draft.auto(formatDate(lastConfirmDayOf(autoFreezeOn)));
}

/** One draft from top to bottom: figures, checks, issues, notes, confirm. */
export function DraftPanel({ report, onClosed }: { report: MonthReport; onClosed: () => void }) {
  const { project, month, logs, checklist, issues } = report;
  const toast = useToast();
  const draft = useDraftText(report);
  const today = useToday();
  const confirm = useConfirmMonth(project.id, month, draft.flush);
  const ended = logs.some((l) => l.tiles !== null);
  // The notes are optional, so having none is not counted as something to look at.
  const warnings = checklist.filter((c) => !c.ok && c.id !== 'REPORT_WRITTEN').length;
  const closed = () => {
    toast.show({ title: m.confirm.toast(project.code, formatMonth(month)), tone: 'success' });
    onClosed();
  };
  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h2 className="text-base font-semibold">
          {m.draft.heading(`${project.code} · ${project.name}`, formatMonth(month))}
        </h2>
        <p className="text-sm text-fg-muted">{draftNote(report, today)}</p>
      </header>
      {ended && <DraftFigures logs={logs} month={month} />}
      {ended && <Checklist items={checklist} />}
      <Card title={m.issues.heading} headingLevel={3} description={m.issues.description} lift={false}>
        <IssueLines issues={issues} none={m.issues.none} />
      </Card>
      <Notes draft={draft} />
      {ended && (
        <ConfirmBar
          {...{ month, warnings, pending: confirm.isPending, error: confirm.error?.message ?? null }}
          onConfirm={() => confirm.mutate(undefined, { onSuccess: closed })}
        />
      )}
    </div>
  );
}
