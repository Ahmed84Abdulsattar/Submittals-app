'use client';

import type { Permission } from '@innovo/contracts';
import { can } from './permissions';
import { useMe } from './use-me';

export interface Permissions {
  isLoading: boolean;
  /** False while the session loads or when it failed: controls stay hidden until the server says yes. */
  can: (permission: Permission) => boolean;
}

/** What the caller may do, from `GET /me`. The UI hides controls; the server still checks every route. */
export function usePermissions(): Permissions {
  const { me, isLoading } = useMe();
  return { isLoading, can: (permission) => can(me, permission) };
}
