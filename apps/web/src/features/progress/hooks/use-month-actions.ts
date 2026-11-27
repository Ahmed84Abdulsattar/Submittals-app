'use client';

import { useToast } from '@innovo/ui';
import { useEffect, useState } from 'react';
import type { LogType } from '@innovo/contracts';
import { formatMonth } from '@/shared/kpi';
import type { DialogRequest, MonthDialogProps } from '../components/month-dialog';
import { progressMessages as text } from '../messages';
import { useCloseMonth, useRecloseMonth } from './use-progress';

/** How long a just-closed month keeps its "stamp" flag: long enough for the month list to refetch after the close. */
const SEAL_WINDOW_MS = 4000;

/** The month an admin has just closed or re-closed (the month seal moment), cleared after the window. */
function useSealed() {
  const [sealed, setSealed] = useState<string | null>(null);
  useEffect(() => {
    if (sealed === null) return undefined;
    const timer = window.setTimeout(() => setSealed(null), SEAL_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [sealed]);
  return [sealed, setSealed] as const;
}

/**
 * Close month and Re-close for the project and the log in view (admin only): the open dialog and the two mutations live together. After a
 * successful close the dialog closes, the month is shown and `sealed` names it so its axis label receives the seal.
 */
export function useMonthActions(
  projectId: string,
  logType: LogType,
  onSealed?: (month: string) => void,
) {
  const toast = useToast();
  const [request, setRequest] = useState<DialogRequest | null>(null);
  const [sealed, setSealed] = useSealed();
  const close = useCloseMonth(projectId, logType);
  const reclose = useRecloseMonth(projectId);
  const done = () => setRequest(null);
  const saved = (title: string, month: string) => () => {
    done();
    setSealed(month);
    onSealed?.(month);
    toast.show({ title, tone: 'success' });
  };
  const open = (next: DialogRequest) => {
    close.reset();
    reclose.reset();
    setRequest(next);
  };
  const dialog: MonthDialogProps = {
    request,
    logType,
    pending: close.isPending || reclose.isPending,
    error: (close.error ?? reclose.error)?.message ?? null,
    onCancel: done,
    onClose: (month) =>
      close.mutate(month, { onSuccess: saved(text.dialog.closedToast(formatMonth(month)), month) }),
    onReclose: (month, reason) =>
      reclose.mutate(
        { month, logType, reason },
        { onSuccess: saved(text.dialog.reclosedToast(formatMonth(month)), month) },
      ),
  };
  return { open, dialog, sealed };
}
