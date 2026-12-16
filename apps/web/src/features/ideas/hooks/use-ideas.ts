'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateIdea, Idea, IdeaListQuery, IdeaPage, SetIdeaStatus, UpdateIdea } from '@innovo/contracts';
import { queryKeys, useApiClient } from '@/shared/api';

/** The Ideas board is company-wide (ADR-0021): one list, not scoped by a project. */
export function useIdeas(query: IdeaListQuery) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.ideas(query),
    queryFn: () => client.listIdeas(query),
    placeholderData: keepPreviousData,
  });
}

function useRefreshIdeas() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.ideaLists() });
}

export function useSaveIdea() {
  const client = useApiClient();
  const refresh = useRefreshIdeas();
  return useMutation({
    /** With an id: changes that idea; without: posts a new one. */
    mutationFn: ({ ideaId, input }: { ideaId: string | null; input: CreateIdea & UpdateIdea }) =>
      ideaId === null ? client.createIdea(input) : client.updateIdea(ideaId, input),
    // Also after a refusal: the idea may have been accepted meanwhile, so its buttons change.
    onSettled: refresh,
  });
}

export function useDeleteIdea() {
  const client = useApiClient();
  const refresh = useRefreshIdeas();
  return useMutation({ mutationFn: (ideaId: string) => client.deleteIdea(ideaId), onSettled: refresh });
}

/** `onSaved` runs even when the saved idea leaves the list (a status filter) and its form with it. */
export function useSetIdeaStatus(onSaved: () => void) {
  const client = useApiClient();
  const refresh = useRefreshIdeas();
  return useMutation({
    mutationFn: ({ ideaId, input }: { ideaId: string; input: SetIdeaStatus }) => client.setIdeaStatus(ideaId, input),
    onSuccess: () => {
      onSaved();
      return refresh();
    },
  });
}

/**
 * My vote on or off. The answered idea replaces the one shown, where it is: the list keeps its order until it is next
 * loaded, so the row does not jump away from the pointer.
 */
export function useVote() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ideaId, voted }: { ideaId: string; voted: boolean }) => client.setIdeaVote(ideaId, voted),
    onSuccess: async (idea: Idea) => {
      queryClient.setQueriesData<IdeaPage>({ queryKey: queryKeys.ideaLists() }, (page) =>
        page === undefined ? page : { ...page, items: page.items.map((i) => (i.id === idea.id ? idea : i)) },
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.ideaLists(), refetchType: 'none' });
    },
  });
}
