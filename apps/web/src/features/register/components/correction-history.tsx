import type { Correction, Submittal } from '@innovo/contracts';
import { Button, ErrorState, Tag, formatDateTime } from '@innovo/ui';
import { useState } from 'react';
import type { RegisterAccess } from '../hooks/use-access';
import { useRowCorrections } from '../hooks/use-corrections';
import { describeField, displayField } from '../lib/fields';
import { registerMessages } from '../messages';
import { WithdrawDialog } from './withdraw-dialog';
import { busyMessageOf } from '@/shared/api';
import { PanelSkeleton } from './panel-skeleton';

const text = registerMessages.correctionHistory;

interface CorrectionHistoryProps {
  submittal: Submittal;
  access: RegisterAccess;
}

function StatusTag({ status }: { status: Correction['status'] }) {
  const open = status === 'ACTIVE' || status === 'CONFLICT';
  return (
    <Tag tone={status === 'CONFLICT' ? 'rejected' : open ? 'information' : 'neutral'} icon={status === 'CONFLICT' ? 'alert' : open ? 'pencil' : 'history'}>
      {text.statuses[status]}
    </Tag>
  );
}

function ClosedNote({ correction: c }: { correction: Correction }) {
  if (c.resolvedBy === null || c.resolvedAt === null) return null;
  return (
    <p className="text-xs text-fg-muted">
      {text.closedBy(c.resolvedBy.name, formatDateTime(c.resolvedAt))}
      {c.resolution !== null && ` · ${text.resolutions[c.resolution]}`}
      {c.resolutionReason && ` · ${c.resolutionReason}`}
    </p>
  );
}

interface EntryProps {
  correction: Correction;
  logType: Submittal['logType'];
  canWithdraw: boolean;
  onWithdraw: (correction: Correction) => void;
}

function Entry({ correction: c, logType, canWithdraw, onWithdraw }: EntryProps) {
  const field = describeField(logType, c.field);
  const open = c.status === 'ACTIVE' || c.status === 'CONFLICT';
  return (
    <li className="flex flex-col gap-1 rounded-md border border-line p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{field.label}</span>
        <StatusTag status={c.status} />
      </div>
      <p>
        <span className="text-fg-muted">{text.from}: </span>
        {displayField(field.kind, c.excelValue)}
        <span className="text-fg-muted"> · {text.to}: </span>
        <span className="font-medium">{displayField(field.kind, c.correctedValue)}</span>
      </p>
      {c.status === 'CONFLICT' && <p className="font-medium">{text.conflictNote(displayField(field.kind, c.conflictExcelValue))}</p>}
      <p>
        <span className="text-fg-muted">{text.reasonLabel}: </span>
        {c.reason}
      </p>
      <p className="text-xs text-fg-muted">{text.by(c.createdBy.name, formatDateTime(c.createdAt))}</p>
      <ClosedNote correction={c} />
      {open && canWithdraw && (
        <div>
          <Button size="sm" variant="secondary" aria-label={text.withdrawFor(field.label)} onClick={() => onWithdraw(c)}>
            {text.withdraw}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Who corrected what and when (old and new value, reason), newest first. The Technical Manager can withdraw open ones. */
export function CorrectionHistory({ submittal, access }: CorrectionHistoryProps) {
  const { data, isPending, isError, error, refetch } = useRowCorrections(submittal.projectId, submittal.id);
  const [withdrawing, setWithdrawing] = useState<Correction | null>(null);
  if (isPending) return <PanelSkeleton label={text.loading} />;
  if (isError) return <ErrorState title={text.loadFailedTitle} message={busyMessageOf(error)} onRetry={() => void refetch()} />;
  if (data.items.length === 0) return <p className="text-sm text-fg-muted">{text.empty}</p>;
  return (
    <>
      <ol aria-label={text.heading} className="flex flex-col gap-2">
        {data.items.map((c) => (
          <Entry key={c.id} correction={c} logType={submittal.logType} canWithdraw={access.canCorrect} onWithdraw={setWithdrawing} />
        ))}
      </ol>
      {withdrawing && <WithdrawDialog correction={withdrawing} onClose={() => setWithdrawing(null)} />}
    </>
  );
}
