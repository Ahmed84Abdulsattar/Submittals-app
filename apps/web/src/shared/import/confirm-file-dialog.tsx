'use client';

import type { FileSummary } from '@innovo/contracts';
import { Button, Modal } from '@innovo/ui';
import { ApiError } from '../api';
import { waitingFileMessages } from './messages';

const m = waitingFileMessages;
const d = m.dialog;

/** Confirming takes data out (the old-format log, or rows of the file in use): it asks first. */
export const asksFirst = (file: FileSummary): boolean => file.waiting?.oldFormat != null || file.counts.removed > 0;

/** One line for the list: what the waiting file brings, changes and takes out. */
export function waitingLine(file: FileSummary): string {
  const { added, changed, removed } = file.counts;
  const old = file.waiting?.oldFormat;
  return file.waiting && old ? m.switches(file.waiting, old) : m.changes(added, changed, removed);
}

/** Why a decision did not go through: the server's own sentence when it sent one. */
export const decisionError = (error: unknown): string => (error instanceof ApiError ? error.reason.message : d.failed);

function Facts({ file }: { file: FileSummary }) {
  const facts = [
    [d.project, `${file.project.code} · ${file.project.name}`],
    [d.log, m.logNames[file.logType]],
    [d.file, file.fileName],
  ] as const;
  return (
    <dl aria-label={d.facts} className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {facts.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-fg-muted">{label}</dt>
          <dd className="m-0 font-medium [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The old-format log leaves: what goes, what comes, what else changes, and the way back. */
function SwitchConsequence({ file }: { file: FileSummary }) {
  const { waiting } = file;
  if (!waiting?.oldFormat) return null;
  return (
    <>
      <p>{d.switchIntro(file.project.code, m.logNames[file.logType])}</p>
      <ul className="list-disc space-y-1 ps-5">
        <li className="font-medium">{d.putAside(waiting.oldFormat)}</li>
        <li className="font-medium">{d.brings(waiting)}</li>
        <li>{d.projectFacts}</li>
        <li>{d.noOldUploads}</li>
      </ul>
      <p className="text-fg-muted">{d.undo}</p>
    </>
  );
}

function RemovalConsequence({ file }: { file: FileSummary }) {
  return (
    <>
      <p className="font-medium">{d.removes(file.counts.removed)}</p>
      <p className="text-fg-muted">{d.previous}</p>
    </>
  );
}

interface Props {
  file: FileSummary;
  busy: boolean;
  /** The last try failed. */
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}

/** The question before a waiting file takes data out: which project, log and file, and exactly what happens. */
export function ConfirmFileDialog({ file, busy, error, onConfirm, onClose }: Props) {
  const footer = (
    <>
      <Button variant="secondary" disabled={busy} onClick={onClose}>
        {d.cancel}
      </Button>
      <Button variant="danger" loading={busy} disabled={busy} onClick={onConfirm}>
        {d.confirm}
      </Button>
    </>
  );
  return (
    <Modal open busy={busy} onClose={onClose} title={d.title} footer={footer} size="sm">
      <div className="space-y-3 text-sm">
        <Facts file={file} />
        {file.waiting?.oldFormat ? <SwitchConsequence file={file} /> : <RemovalConsequence file={file} />}
        {error != null && (
          <p role="alert" className="font-medium">
            {decisionError(error)}
          </p>
        )}
      </div>
    </Modal>
  );
}
