'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateLesson, LessonListQuery, UpdateLesson } from '@innovo/contracts';
import { useApiClient } from '@/shared/api';

const ROOT = 'lessons';

/** Lessons learned are company-wide (D46): one list, not scoped by a project. */
export function useLessons(query: LessonListQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: [ROOT, query] as const,
    queryFn: () => client.listLessons(query),
    placeholderData: keepPreviousData,
  });
}

/** Every lesson list is stale after a write. */
function useRefreshLessons() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [ROOT] });
}

export function useCreateLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useMutation({
    mutationFn: (input: CreateLesson) => client.createLesson(input),
    onSuccess: refresh,
  });
}

export function useUpdateLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useMutation({
    mutationFn: ({ lessonId, input }: { lessonId: string; input: UpdateLesson }) =>
      client.updateLesson(lessonId, input),
    onSuccess: refresh,
  });
}

export function useDeleteLesson() {
  const client = useApiClient();
  const refresh = useRefreshLessons();
  return useMutation({
    mutationFn: (lessonId: string) => client.deleteLesson(lessonId),
    onSuccess: refresh,
  });
}
