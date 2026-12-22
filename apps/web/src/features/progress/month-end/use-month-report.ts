'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import type { CloseBaseline, MonthReport, MonthReportText } from '@innovo/contracts';
import { queryKeys, useApiClient, useInvalidateProject, useSingleMutation } from '@/shared/api';

/** Every ended month of an active project that is still open, newest first (admins only). */
export function useWaitingMonths(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.monthsAwaitingClose(),
    queryFn: () => client.listMonthsAwaitingClose(),
    enabled,
  });
}

/** The written report of one month: the draft (admins) or the frozen one. */
export function useMonthReport(projectId: string, month: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.monthReport(projectId, month),
    queryFn: () => client.getMonthReport(projectId, month),
  });
}

interface SaveInput {
  text: MonthReportText;
  reason?: string;
}

function useSaveOptions(projectId: string, month: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return {
    mutationFn: (input: SaveInput) => client.saveMonthReport(projectId, month, input),
    onSuccess: (report: MonthReport) => queryClient.setQueryData(queryKeys.monthReport(projectId, month), report),
  };
}

/** Saves the notes of a draft; every save is sent, one after the other (`useDraftText`), each with the newest text. */
export function useSaveReport(projectId: string, month: string) {
  return useMutation(useSaveOptions(projectId, month));
}

/** Changes the notes of a closed month, once per click: every save of a closed month is a new version. */
export function useEditClosedReport(projectId: string, month: string) {
  return useSingleMutation(useSaveOptions(projectId, month));
}

const sameText = (a: MonthReportText, b: MonthReportText) =>
  a.technicalIssues === b.technicalIssues && a.actionsTaken === b.actionsTaken && a.impactNotes === b.impactNotes;

/**
 * The notes of a draft: saved when the writer leaves a box; `flush` is awaited before the month is closed. Saves run one
 * after the other and each sends the newest text, so once `flush` is done nothing typed is still on its way.
 */
export function useDraftText({ project, month, text: initial }: MonthReport) {
  const save = useSaveReport(project.id, month);
  const [text, setShown] = useState(initial);
  const latest = useRef(initial);
  const stored = useRef(initial);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const setText = (next: MonthReportText) => {
    latest.current = next;
    setShown(next);
  };
  const saveIfChanged = async (): Promise<void> => {
    const wanted = latest.current;
    if (sameText(stored.current, wanted)) return;
    await save.mutateAsync({ text: wanted });
    stored.current = wanted;
  };
  const flush = (): Promise<void> => {
    queue.current = queue.current.catch(() => undefined).then(saveIfChanged);
    return queue.current;
  };
  return { text, setText, flush, saving: save.isPending, saved: save.isSuccess, failed: save.isError };
}

/** Closes every waiting month of the project up to one month, as a baseline (ADR-0010 A5). */
export function useCloseOlder(projectId: string) {
  const client = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useSingleMutation({
    mutationFn: (input: CloseBaseline) => client.closeBaseline(projectId, input),
    // Also after an error: the months before the one that failed are closed.
    onSettled: refresh,
  });
}

/** Closes every open log of the month together with the written report; the project's cached answers are refreshed. */
export function useConfirmMonth(projectId: string, month: string, flush: () => Promise<void>) {
  const client = useApiClient();
  const refresh = useInvalidateProject(projectId);
  return useSingleMutation({
    mutationFn: async () => {
      await flush();
      return client.closeMonth(projectId, month, {});
    },
    onSuccess: refresh,
  });
}
