'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateLesson,
  LessonListQuery,
  ProposeLessonChange,
  ReviewLesson,
  UpdateLesson,
} from '@innovo/contracts';
import { queryKeys, useApiClient, useSingleMutation } from '@/shared/api';
import { COUNT_ONLY_PAGE_SIZE } from '@/shared/lists';

/** Lessons learned are company-wide (D46): one list, not scoped by a project. */
export function useLessons(query: LessonListQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.lessons(query),
    queryFn: () => client.listLessons(query),
    placeholderData: keepPreviousData,
  });
}

/** How many lessons and proposed changes wait for a reviewer; asked for reviewers only (`lessons:approve`). */
export function useWaitingCount(canApprove: boolean): number | undefined {
  const client = useApiClient();
  const query = { review: 'waiting', page: 1, pageSize: COUNT_ONLY_PAGE_SIZE } as const;
  const waiting = useQuery({
    queryKey: queryKeys.lessons(query),
    queryFn: () => client.listLessons(query),
    enabled: canApprove,
  });
  return waiting.data?.total;
}

/**
 * Every lesson list is stale after a write, also after a refused one: a conflict means somebody else changed it. Every
 * write is sent once per click: a second review or submit of the same lesson is refused as a conflict after the success.
 */
function useRefreshLessons() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.lessonsAll() });
}

export function useCreateLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useSingleMutation({
    mutationFn: (input: CreateLesson) => client.createLesson(input),
    onSettled: refresh,
  });
}

export function useUpdateLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useSingleMutation({
    mutationFn: ({ lessonId, input }: { lessonId: string; input: UpdateLesson }) =>
      client.updateLesson(lessonId, input),
    onSettled: refresh,
  });
}

export function useDeleteLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useSingleMutation({
    mutationFn: (lessonId: string) => client.deleteLesson(lessonId),
    onSettled: refresh,
  });
}

export function useSubmitLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useSingleMutation({
    mutationFn: (lessonId: string) => client.submitLesson(lessonId),
    onSettled: refresh,
  });
}

export function useReviewLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useSingleMutation({
    mutationFn: ({ lessonId, input }: { lessonId: string; input: ReviewLesson }) => client.reviewLesson(lessonId, input),
    onSettled: refresh,
  });
}

export function useProposeChange() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useSingleMutation({
    mutationFn: ({ lessonId, input }: { lessonId: string; input: ProposeLessonChange }) => client.proposeLessonChange(lessonId, input),
    onSettled: refresh,
  });
}

export function useWithdrawChange() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useSingleMutation({
    mutationFn: (lessonId: string) => client.withdrawLessonChange(lessonId),
    onSettled: refresh,
  });
}
