'use client';

import { useQuery } from '@tanstack/react-query';
import type { User, UserList } from '@innovo/contracts';
import { queryKeys, useApiClient } from '../api';

/**
 * The accounts (administrators only), or the part of the list `select` takes: every screen shares one answer. Pass a
 * `select` that stays the same function between renders.
 */
export function useUsers<T = UserList>(select?: (list: UserList) => T) {
  const client = useApiClient();
  return useQuery<UserList, Error, T>({ queryKey: queryKeys.users(), queryFn: () => client.listUsers(), select });
}

const membersOf = (list: UserList): User[] => list.items.filter((u) => u.status === 'ACTIVE' && u.role !== 'ADMIN');

/** Who can be made a member of a project: active accounts, without the administrators (they see every project). */
export const usePossibleMembers = () => useUsers(membersOf);
