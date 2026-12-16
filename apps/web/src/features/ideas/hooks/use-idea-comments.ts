'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys, useApiClient } from '@/shared/api';

export function useIdeaComments(ideaId: string) {
  const client = useApiClient();
  return useQuery({ queryKey: queryKeys.ideaComments(ideaId), queryFn: () => client.listIdeaComments(ideaId) });
}

/** The comments of the idea, and the comment counts of the lists, are stale after a write. */
function useRefreshComments(ideaId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.ideaComments(ideaId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.ideaLists() }),
    ]);
}

export function useAddIdeaComment(ideaId: string) {
  const client = useApiClient();
  const refresh = useRefreshComments(ideaId);
  return useMutation({ mutationFn: (text: string) => client.addIdeaComment(ideaId, { text }), onSuccess: refresh });
}

export function useDeleteIdeaComment(ideaId: string) {
  const client = useApiClient();
  const refresh = useRefreshComments(ideaId);
  return useMutation({
    mutationFn: (commentId: string) => client.deleteIdeaComment(ideaId, commentId),
    onSuccess: refresh,
  });
}
